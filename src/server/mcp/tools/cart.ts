import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { withAliases } from "@/server/mcp/aliases";
import { formatCartForMcp, viewCartOutputSchema } from "@/server/mcp/tools/read";
import { wrapMcpTool } from "@/server/mcp/wrap";
import {
  addCartItem,
  clearCart,
  removeCartDish,
  updateCartDishQuantity,
} from "@/server/services/cart";

const addToCartInputSchema = withAliases(
  z.object({
    dish_id: z.string().trim().min(1).describe("Dish ID to add, for example D0001"),
    quantity: z
      .number()
      .int()
      .min(1)
      .max(50)
      .optional()
      .default(1)
      .describe("Quantity to add (1 to 50, default 1)"),
    eater_id: z
      .string()
      .uuid()
      .nullable()
      .optional()
      .describe("Optional table member UUID; omit for shared dish checked against everyone"),
    replace: z
      .boolean()
      .optional()
      .default(false)
      .describe("If true, clears an existing cart from another restaurant before adding"),
  }),
  {
    dishId: "dish_id",
    qty: "quantity",
  }
);

const updateCartItemInputSchema = withAliases(
  z.object({
    dish_id: z.string().trim().min(1).describe("Dish ID in the cart (for example D0001)"),
    quantity: z.number().int().min(0).max(50).describe("New quantity (0 removes the item)"),
  }),
  {
    dishId: "dish_id",
    item_id: "dish_id",
    qty: "quantity",
  }
);

const removeFromCartInputSchema = withAliases(
  z.object({
    dish_id: z.string().trim().min(1).describe("Dish ID to remove from the cart"),
  }),
  {
    dishId: "dish_id",
    item_id: "dish_id",
  }
);

const emptyInputSchema = withAliases(z.object({}), {});

export function registerCartTools(server: McpServer): void {
  server.registerTool(
    "add_to_cart",
    {
      title: "Add Dish to Cart",
      description:
        "Add a dish to the cart after checking restaurant status, city match, diet, and allergens. Returns up to 3 safe alternatives if blocked.",
      inputSchema: addToCartInputSchema,
      outputSchema: viewCartOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    wrapMcpTool("add_to_cart", async (args, userId) => {
      const cart = await addCartItem(userId, {
        dish_id: args.dish_id,
        quantity: args.quantity ?? 1,
        eater_id: args.eater_id,
        replace: args.replace ?? false,
      });
      return formatCartForMcp(cart);
    })
  );

  server.registerTool(
    "update_cart_item",
    {
      title: "Update Cart Item Quantity",
      description:
        "Change the quantity of a dish already in the cart (set quantity to 0 to remove it).",
      inputSchema: updateCartItemInputSchema,
      outputSchema: viewCartOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    wrapMcpTool("update_cart_item", async (args, userId) => {
      const cart = await updateCartDishQuantity(userId, args.dish_id, args.quantity);
      return formatCartForMcp(cart);
    })
  );

  server.registerTool(
    "remove_from_cart",
    {
      title: "Remove Dish from Cart",
      description: "Remove a dish from the current user's cart.",
      inputSchema: removeFromCartInputSchema,
      outputSchema: viewCartOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    wrapMcpTool("remove_from_cart", async (args, userId) => {
      const cart = await removeCartDish(userId, args.dish_id);
      return formatCartForMcp(cart);
    })
  );

  server.registerTool(
    "clear_cart",
    {
      title: "Clear Cart",
      description: "Remove all items from the current user's cart.",
      inputSchema: emptyInputSchema,
      outputSchema: viewCartOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    wrapMcpTool("clear_cart", async (_args, userId) => {
      const cart = await clearCart(userId);
      return formatCartForMcp(cart);
    })
  );
}
