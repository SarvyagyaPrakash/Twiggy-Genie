import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { AppError } from "@/server/contracts/errors";
import type { OrderStatus } from "@/server/contracts/orders";
import { ORDER_STATUSES } from "@/server/contracts/orders";
import { dietSchema } from "@/server/contracts/safety";
import { withAliases } from "@/server/mcp/aliases";
import { wrapMcpTool } from "@/server/mcp/wrap";
import {
  cancelOrder,
  getLatestOrder,
  getOrderById,
  placeOrder,
  previewOrder,
} from "@/server/services/orders";
import { computeEtaLeftMinutes, getNextOrderStatus } from "@/server/services/simulator";

const NEXT_STEP_MESSAGE =
  "Show this summary to the user and wait for an explicit yes before calling place_order.";

const previewOrderInputSchema = withAliases(
  z.object({
    max_total: z.number().int().positive().optional().describe("Optional maximum total in rupees"),
    max_eta: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("Optional maximum delivery ETA in minutes"),
    acknowledge_over_budget: z
      .boolean()
      .optional()
      .default(false)
      .describe("Only set true after the user explicitly agrees to exceed their default_budget"),
    acknowledge_high_value: z
      .boolean()
      .optional()
      .default(false)
      .describe("Only set true after the user explicitly approves an order above ₹2000"),
  }),
  {}
);

const previewOrderOutputSchema = z.object({
  confirmation_id: z.string(),
  expires_at: z.string(),
  restaurant: z.object({
    id: z.string(),
    name: z.string(),
    city: z.string(),
    cuisine: z.string(),
    open_hours: z.string(),
  }),
  items: z.array(
    z.object({
      dish_id: z.string(),
      name: z.string(),
      price: z.number().int(),
      quantity: z.number().int(),
      line_total: z.number().int(),
      eater_id: z.string().optional(),
      eater_name: z.string().optional(),
    })
  ),
  total: z.number().int(),
  eta_minutes: z.number().int(),
  eta_estimated: z.boolean(),
  address_snapshot: z.string(),
  safety_receipt: z.object({
    checked_at: z.string(),
    all_passed: z.boolean(),
    effective_diet: dietSchema,
    effective_allergens: z.array(z.string()),
    rules: z.array(
      z.object({
        rule: z.string(),
        ok: z.boolean(),
        code: z.string(),
        message: z.string(),
      })
    ),
  }),
  warnings: z.array(z.string()),
  next_step: z.string(),
});

const placeOrderInputSchema = withAliases(
  z.object({
    confirmation_id: z
      .string()
      .trim()
      .min(1)
      .describe("Required confirmation_id returned by preview_order"),
  }),
  {
    confirmationId: "confirmation_id",
  }
);

const placeOrderOutputSchema = z.object({
  order_id: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  restaurant_city: z.string(),
  status: z.enum(ORDER_STATUSES),
  total: z.number().int(),
  eta_minutes: z.number().int(),
  placed_at: z.string(),
  items: z.array(
    z.object({
      dish_id: z.string(),
      name: z.string(),
      price: z.number().int(),
      quantity: z.number().int(),
      line_total: z.number().int(),
      eater_id: z.string().optional(),
      eater_name: z.string().optional(),
    })
  ),
});

const trackOrderInputSchema = withAliases(
  z.object({
    order_id: z
      .string()
      .uuid()
      .optional()
      .describe("Order UUID to track; omit to track the user's most recent order"),
  }),
  {
    orderId: "order_id",
    id: "order_id",
  }
);

const trackOrderOutputSchema = z.object({
  order_id: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  status: z.enum(ORDER_STATUSES),
  eta_minutes: z.number().int(),
  eta_left_minutes: z.number().int(),
  next_status: z.enum(ORDER_STATUSES).optional(),
  placed_at: z.string(),
  cancelled_at: z.string().optional(),
  events: z.array(
    z.object({
      status: z.enum(ORDER_STATUSES),
      at: z.string(),
    })
  ),
});

const cancelOrderInputSchema = withAliases(
  z.object({
    order_id: z
      .string()
      .uuid()
      .describe("Order UUID to cancel (allowed only in PLACED or ACCEPTED)"),
  }),
  {
    orderId: "order_id",
    id: "order_id",
  }
);

const cancelOrderOutputSchema = z.object({
  order_id: z.string(),
  status: z.enum(ORDER_STATUSES),
  cancelled_at: z.string().optional(),
  events: z.array(
    z.object({
      status: z.enum(ORDER_STATUSES),
      at: z.string(),
    })
  ),
});

export function registerOrderTools(server: McpServer): void {
  server.registerTool(
    "preview_order",
    {
      title: "Preview Order",
      description:
        "Run all safety, budget, and ETA checks on the current cart and issue a 10-minute confirmation_id. Show the summary to the user before placing.",
      inputSchema: previewOrderInputSchema,
      outputSchema: previewOrderOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    wrapMcpTool("preview_order", async (args, userId) => {
      const preview = await previewOrder(userId, {
        max_total: args.max_total,
        max_eta: args.max_eta,
        acknowledge_over_budget: args.acknowledge_over_budget ?? false,
        acknowledge_high_value: args.acknowledge_high_value ?? false,
      });

      const warnings: string[] = [];
      if (args.acknowledge_over_budget) {
        warnings.push("Order exceeds your default budget (acknowledged by user).");
      }
      if (args.acknowledge_high_value && preview.total > 2000) {
        warnings.push("Order total exceeds ₹2000 (acknowledged by user).");
      }

      return {
        ...preview,
        items: preview.items.map((item) => ({
          dish_id: item.dish_id,
          name: item.name,
          price: item.price,
          quantity: item.quantity,
          line_total: item.line_total,
          ...(item.eater_id !== null ? { eater_id: item.eater_id } : {}),
        })),
        warnings,
        next_step: NEXT_STEP_MESSAGE,
      };
    })
  );

  server.registerTool(
    "place_order",
    {
      title: "Place Order",
      description:
        "Places the order. Only call after preview_order and after the user has clearly said yes to that exact preview. Needs the confirmation_id from preview_order. Never set the acknowledge flags yourself; set them only when the user has explicitly agreed to the warning.",
      inputSchema: placeOrderInputSchema,
      outputSchema: placeOrderOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    wrapMcpTool("place_order", async (args, userId) => {
      try {
        const order = await placeOrder(userId, args.confirmation_id);
        return {
          order_id: order.id,
          restaurant_id: order.restaurant_id,
          restaurant_name: order.restaurant_name,
          restaurant_city: order.restaurant_city,
          status: order.status,
          total: order.total,
          eta_minutes: order.eta_minutes,
          placed_at: order.placed_at,
          items: order.items.map((item) => ({
            dish_id: item.dish_id,
            name: item.name,
            price: item.price,
            quantity: item.quantity,
            line_total: item.line_total,
            ...(item.eater_id !== null ? { eater_id: item.eater_id } : {}),
          })),
        };
      } catch (err) {
        if (err instanceof AppError && err.code === "CONFIRMATION_USED") {
          throw new AppError(409, "CONFIRMATION_ALREADY_USED", err.message, err.details);
        }
        throw err;
      }
    })
  );

  server.registerTool(
    "track_order",
    {
      title: "Track Order",
      description:
        "Check an order's current simulated status, remaining ETA minutes, timeline events, and next status. Omit order_id to track the latest order.",
      inputSchema: trackOrderInputSchema,
      outputSchema: trackOrderOutputSchema,
      annotations: {
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    wrapMcpTool("track_order", async (args, userId) => {
      const order = args.order_id
        ? await getOrderById(userId, args.order_id)
        : await getLatestOrder(userId);

      const status = order.status as OrderStatus;
      const nextStatus = getNextOrderStatus(status);
      return {
        order_id: order.id,
        restaurant_id: order.restaurant_id,
        restaurant_name: order.restaurant_name,
        status,
        eta_minutes: order.eta_minutes,
        eta_left_minutes: computeEtaLeftMinutes(
          new Date(order.placed_at),
          order.eta_minutes,
          status
        ),
        ...(nextStatus !== null ? { next_status: nextStatus } : {}),
        placed_at: order.placed_at,
        ...(order.cancelled_at !== null ? { cancelled_at: order.cancelled_at } : {}),
        events: order.events.map((e) => ({
          status: e.status as OrderStatus,
          at: e.at,
        })),
      };
    })
  );

  server.registerTool(
    "cancel_order",
    {
      title: "Cancel Order",
      description:
        "Cancel an order for the current user. Only allowed while status is PLACED or ACCEPTED.",
      inputSchema: cancelOrderInputSchema,
      outputSchema: cancelOrderOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    wrapMcpTool("cancel_order", async (args, userId) => {
      const order = await cancelOrder(userId, args.order_id);
      return {
        order_id: order.id,
        status: order.status,
        ...(order.cancelled_at !== null ? { cancelled_at: order.cancelled_at } : {}),
        events: order.events.map((e) => ({
          status: e.status as OrderStatus,
          at: e.at,
        })),
      };
    })
  );
}
