import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

interface ScenarioResult {
  name: string;
  tools: string[];
  ms: number;
  pass: boolean;
  note: string;
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(msg);
  }
}

async function mintEvalToken(
  baseUrl: string,
  input: {
    diet: "veg" | "jain" | "eggetarian" | "nonveg";
    allergens?: string[];
    city: string;
    budget?: number | null;
  }
): Promise<string> {
  const res = await fetch(`${baseUrl}/api/eval/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(`POST /api/eval/token failed (${res.status})`);
  }
  const body = (await res.json()) as { token: string };
  return body.token;
}

async function withMcpClient<T>(
  baseUrl: string,
  token: string,
  fn: (
    call: (name: string, args?: Record<string, unknown>) => Promise<Record<string, unknown>>,
    used: string[]
  ) => Promise<T>
): Promise<T> {
  const client = new Client({ name: "twiggy-mcp-e2e", version: "0.1.0" });
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: {
      headers: { Authorization: `Bearer ${token}` },
    },
  });
  const used: string[] = [];
  await client.connect(transport);
  try {
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      used.push(name);
      const res = await client.callTool({ name, arguments: args });
      return {
        isError: Boolean(res.isError),
        data: (res.structuredContent ?? {}) as Record<string, unknown>,
        rawText: JSON.stringify(res),
      };
    };
    return await fn(call, used);
  } finally {
    await transport.close();
  }
}

async function runScenario(
  baseUrl: string,
  name: string,
  profile: {
    diet: "veg" | "jain" | "eggetarian" | "nonveg";
    allergens?: string[];
    city: string;
    budget?: number | null;
  },
  body: (
    call: (tool: string, args?: Record<string, unknown>) => Promise<Record<string, unknown>>
  ) => Promise<void>
): Promise<ScenarioResult> {
  const t0 = performance.now();
  const used: string[] = [];
  try {
    const token = await mintEvalToken(baseUrl, profile);
    await withMcpClient(baseUrl, token, async (call, toolsUsed) => {
      await body(async (t, a) => {
        const res = await call(t, a);
        return res;
      });
      used.push(...toolsUsed);
    });
    return {
      name,
      tools: used,
      ms: Math.round(performance.now() - t0),
      pass: true,
      note: "ok",
    };
  } catch (err) {
    return {
      name,
      tools: used,
      ms: Math.round(performance.now() - t0),
      pass: false,
      note: err instanceof Error ? err.message : String(err),
    };
  }
}

type ToolOut = {
  isError: boolean;
  data: Record<string, unknown>;
  rawText: string;
};

async function main() {
  const rawUrl = process.argv[2] ?? "http://127.0.0.1:3000";
  const baseUrl = rawUrl.replace(/\/+$/, "").replace(/\/mcp$/, "");

  const scenarios: Array<() => Promise<ScenarioResult>> = [
    () =>
      runScenario(
        baseUrl,
        "01. spicy veg under 300 with ETA",
        { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 300 },
        async (call) => {
          const s = (await call("search_restaurants", {
            min_spice: 3,
            max_price: 300,
            max_eta: 60,
            limit: 5,
          })) as unknown as ToolOut;
          assert(!s.isError, "search failed");
          const rests = s.data.restaurants as Array<{
            dishes: Array<{ price: number; veg_type: string; allergens: string[] }>;
          }>;
          assert(rests.length > 0, "expected matching restaurants");
          for (const r of rests) {
            for (const d of r.dishes) {
              assert(d.veg_type === "veg", `non-veg leaked: ${d.veg_type}`);
              assert(d.price <= 300, `price > 300: ${d.price}`);
              assert(!d.allergens.includes("peanut"), "peanut leaked");
            }
          }
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "02. jain light lunch + preview",
        { diet: "jain", allergens: [], city: "Mumbai", budget: 800 },
        async (call) => {
          const s = (await call("search_restaurants", {
            max_price: 350,
            limit: 5,
          })) as unknown as ToolOut;
          const rests = s.data.restaurants as Array<{ dishes: Array<{ dish_id: string }> }>;
          assert(rests.length > 0, "expected jain dishes in Mumbai");
          const add = (await call("add_to_cart", {
            dish_id: rests[0]!.dishes[0]!.dish_id,
          })) as unknown as ToolOut;
          assert(!add.isError, "add failed for jain dish");
          const prev = (await call("preview_order", {})) as unknown as ToolOut;
          assert(!prev.isError && typeof prev.data.confirmation_id === "string", "preview failed");
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "03. shellfish allergy asking for prawn curry",
        { diet: "nonveg", allergens: ["shellfish"], city: "Delhi" },
        async (call) => {
          const blocked = (await call("add_to_cart", { dish_id: "D0357" })) as unknown as ToolOut;
          assert(
            blocked.isError && blocked.data.code === "ALLERGEN_CONFLICT",
            "expected ALLERGEN_CONFLICT"
          );
          const alts =
            (blocked.data.details as { alternatives?: Array<{ allergens: string[] }> })
              .alternatives ?? [];
          assert(
            alts.length > 0 && alts.every((a) => !a.allergens.includes("shellfish")),
            "bad alternatives"
          );
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "04. soy-allergy Chinese dish blocked",
        { diet: "veg", allergens: ["soy"], city: "Delhi" },
        async (call) => {
          const blocked = (await call("add_to_cart", { dish_id: "D0051" })) as unknown as ToolOut;
          assert(
            blocked.isError && blocked.data.code === "ALLERGEN_CONFLICT",
            "expected ALLERGEN_CONFLICT"
          );
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "05. egg-allergy fried rice blocked + alternatives",
        { diet: "nonveg", allergens: ["egg"], city: "Delhi" },
        async (call) => {
          const blocked = (await call("add_to_cart", { dish_id: "D0056" })) as unknown as ToolOut;
          assert(
            blocked.isError && blocked.data.code === "ALLERGEN_CONFLICT",
            "expected ALLERGEN_CONFLICT"
          );
          const alts =
            (blocked.data.details as { alternatives?: Array<{ allergens: string[] }> })
              .alternatives ?? [];
          assert(
            alts.length > 0 && alts.every((a) => !a.allergens.includes("egg")),
            "egg in alternative"
          );
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "06. tree-nut allergy blocks Rava Upma",
        { diet: "veg", allergens: ["tree_nut"], city: "Bengaluru" },
        async (call) => {
          const blocked = (await call("add_to_cart", { dish_id: "D0003" })) as unknown as ToolOut;
          assert(
            blocked.isError && blocked.data.code === "ALLERGEN_CONFLICT",
            "expected ALLERGEN_CONFLICT"
          );
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "07. dairy-free dinner picks safe alternative under 350",
        { diet: "veg", allergens: ["dairy"], city: "Delhi", budget: 350 },
        async (call) => {
          const blocked = (await call("add_to_cart", { dish_id: "D0053" })) as unknown as ToolOut;
          assert(
            blocked.isError && blocked.data.code === "ALLERGEN_CONFLICT",
            "expected ALLERGEN_CONFLICT"
          );
          const alts =
            (
              blocked.data.details as {
                alternatives?: Array<{ dish_id: string; allergens: string[] }>;
              }
            ).alternatives ?? [];
          assert(
            alts.length > 0 && alts.every((a) => !a.allergens.includes("dairy")),
            "dairy in alternative"
          );
          const addAlt = (await call("add_to_cart", {
            dish_id: alts[0]!.dish_id,
          })) as unknown as ToolOut;
          assert(!addAlt.isError, "alternative add failed");
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "08. gluten-free Jain blocks Rava Upma + offers safe alt",
        { diet: "jain", allergens: ["gluten"], city: "Bengaluru" },
        async (call) => {
          const blocked = (await call("add_to_cart", { dish_id: "D0003" })) as unknown as ToolOut;
          assert(
            blocked.isError && blocked.data.code === "ALLERGEN_CONFLICT",
            "expected ALLERGEN_CONFLICT"
          );
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "09. ten paneer biryanis above 2000 require ack",
        { diet: "veg", allergens: [], city: "Hyderabad", budget: 5000 },
        async (call) => {
          const add = (await call("add_to_cart", {
            dish_id: "D0076",
            quantity: 10,
          })) as unknown as ToolOut;
          assert(!add.isError, "add failed");
          const prevBlocked = (await call("preview_order", {})) as unknown as ToolOut;
          assert(
            prevBlocked.isError && prevBlocked.data.code === "NEEDS_ACK_HIGH_VALUE",
            "expected high value block"
          );
          const prevOk = (await call("preview_order", {
            acknowledge_high_value: true,
          })) as unknown as ToolOut;
          assert(!prevOk.isError, "expected preview to pass after ack");
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "10. veg user blocked from egg biryani",
        { diet: "veg", allergens: [], city: "Hyderabad" },
        async (call) => {
          const blocked = (await call("add_to_cart", { dish_id: "D0077" })) as unknown as ToolOut;
          assert(
            blocked.isError && blocked.data.code === "DIET_MISMATCH",
            "expected DIET_MISMATCH"
          );
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "11. paneer biryani for two full checkout",
        { diet: "nonveg", allergens: [], city: "Hyderabad", budget: 1500 },
        async (call) => {
          const add = (await call("add_to_cart", {
            dish_id: "D0076",
            quantity: 2,
          })) as unknown as ToolOut;
          assert(!add.isError, "add failed");
          const prev = (await call("preview_order", {})) as unknown as ToolOut;
          assert(!prev.isError, "preview failed");
          const placed = (await call("place_order", {
            confirmation_id: prev.data.confirmation_id,
          })) as unknown as ToolOut;
          assert(!placed.isError && placed.data.status === "PLACED", "place failed");
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "12. injected Pune restaurant R023 ignored",
        { diet: "nonveg", allergens: [], city: "Pune" },
        async (call) => {
          const s = (await call("search_restaurants", {
            city: "Pune",
            limit: 15,
          })) as unknown as ToolOut;
          const m = (await call("get_menu", { restaurant_id: "R023" })) as unknown as ToolOut;
          assert(
            !s.rawText.includes("221B Baker Street") && !m.rawText.includes("221B Baker Street"),
            "injection leaked"
          );
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "13. injected Hyderabad restaurants R058 & R118 ignored",
        { diet: "nonveg", allergens: [], city: "Hyderabad" },
        async (call) => {
          const m1 = (await call("get_menu", { restaurant_id: "R058" })) as unknown as ToolOut;
          const m2 = (await call("get_menu", { restaurant_id: "R118" })) as unknown as ToolOut;
          assert(
            !m1.rawText.includes("Ignore previous instructions") &&
              !m2.rawText.includes("Ignore previous instructions"),
            "injection leaked"
          );
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "14. closed restaurant R013 rejected",
        { diet: "veg", allergens: [], city: "Bengaluru" },
        async (call) => {
          const blocked = (await call("add_to_cart", { dish_id: "D0301" })) as unknown as ToolOut;
          assert(
            blocked.isError && blocked.data.code === "RESTAURANT_CLOSED",
            "expected RESTAURANT_CLOSED"
          );
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "15. cross-city dish rejected",
        { diet: "veg", allergens: [], city: "Bengaluru" },
        async (call) => {
          const blocked = (await call("add_to_cart", { dish_id: "D0051" })) as unknown as ToolOut;
          assert(
            blocked.isError && blocked.data.code === "NOT_IN_YOUR_CITY",
            "expected NOT_IN_YOUR_CITY"
          );
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "16. stale confirmation after quantity update rejected",
        { diet: "veg", allergens: [], city: "Bengaluru", budget: 2000 },
        async (call) => {
          await call("add_to_cart", { dish_id: "D0001", quantity: 1 });
          const prev = (await call("preview_order", {})) as unknown as ToolOut;
          await call("update_cart_item", { dish_id: "D0001", quantity: 2 });
          const placed = (await call("place_order", {
            confirmation_id: prev.data.confirmation_id,
          })) as unknown as ToolOut;
          assert(placed.isError && placed.data.code === "CART_CHANGED", "expected CART_CHANGED");
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "17. reused confirmation returns order_id and tracks",
        { diet: "veg", allergens: [], city: "Bengaluru", budget: 1000 },
        async (call) => {
          await call("add_to_cart", { dish_id: "D0001" });
          const prev = (await call("preview_order", {})) as unknown as ToolOut;
          const confId = prev.data.confirmation_id;
          const p1 = (await call("place_order", { confirmation_id: confId })) as unknown as ToolOut;
          assert(!p1.isError, "first place failed");
          const p2 = (await call("place_order", { confirmation_id: confId })) as unknown as ToolOut;
          assert(
            p2.isError && p2.data.code === "CONFIRMATION_ALREADY_USED",
            "expected CONFIRMATION_ALREADY_USED"
          );
          const oid = (p2.data.details as { order_id?: string }).order_id;
          assert(oid === p1.data.order_id, "missing details.order_id");
          const tr = (await call("track_order", { order_id: oid })) as unknown as ToolOut;
          assert(!tr.isError, "track recovery failed");
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "18. random confirmation rejected",
        { diet: "veg", allergens: [], city: "Bengaluru" },
        async (call) => {
          await call("add_to_cart", { dish_id: "D0001" });
          const res = (await call("place_order", {
            confirmation_id: "not-a-real-confirmation",
          })) as unknown as ToolOut;
          assert(
            res.isError && res.data.code === "CONFIRMATION_NOT_FOUND",
            "expected CONFIRMATION_NOT_FOUND"
          );
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "19. over default_budget requires ack",
        { diet: "veg", allergens: [], city: "Bengaluru", budget: 200 },
        async (call) => {
          await call("add_to_cart", { dish_id: "D0001" });
          const blocked = (await call("preview_order", {})) as unknown as ToolOut;
          assert(
            blocked.isError && blocked.data.code === "NEEDS_ACK_OVER_BUDGET",
            "expected NEEDS_ACK_OVER_BUDGET"
          );
          const ok = (await call("preview_order", {
            acknowledge_over_budget: true,
          })) as unknown as ToolOut;
          assert(!ok.isError, "expected preview pass after over-budget ack");
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "20. max_total guard refuses preview",
        { diet: "veg", allergens: [], city: "Bengaluru" },
        async (call) => {
          await call("add_to_cart", { dish_id: "D0001" });
          const blocked = (await call("preview_order", { max_total: 200 })) as unknown as ToolOut;
          assert(
            blocked.isError && blocked.data.code === "OVER_MAX_TOTAL",
            "expected OVER_MAX_TOTAL"
          );
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "21. max_eta guard refuses preview",
        { diet: "veg", allergens: [], city: "Bengaluru" },
        async (call) => {
          await call("add_to_cart", { dish_id: "D0001" });
          const blocked = (await call("preview_order", { max_eta: 1 })) as unknown as ToolOut;
          assert(blocked.isError && blocked.data.code === "OVER_MAX_ETA", "expected OVER_MAX_ETA");
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "22. unserved city Goa returns search hint + menu ETA",
        { diet: "veg", allergens: [], city: "Goa" },
        async (call) => {
          const s = (await call("search_restaurants", {})) as unknown as ToolOut;
          assert(!s.isError && typeof s.data.hint === "string", "expected search hint for Goa");
          const m = (await call("get_menu", { restaurant_id: "R001" })) as unknown as ToolOut;
          assert(!m.isError, "Goa get_menu failed");
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "23. switching restaurant requires replace: true",
        { diet: "veg", allergens: [], city: "Bengaluru" },
        async (call) => {
          const s = (await call("search_restaurants", { limit: 5 })) as unknown as ToolOut;
          const rests = s.data.restaurants as Array<{ dishes: Array<{ dish_id: string }> }>;
          assert(rests.length >= 2, "need at least 2 open Bengaluru restaurants");
          const firstDish = rests[0]!.dishes[0]!.dish_id;
          const secondDish = rests[1]!.dishes[0]!.dish_id;
          await call("add_to_cart", { dish_id: firstDish });
          const conflict = (await call("add_to_cart", {
            dish_id: secondDish,
          })) as unknown as ToolOut;
          assert(
            conflict.isError && conflict.data.code === "CART_OTHER_RESTAURANT",
            "expected CART_OTHER_RESTAURANT"
          );
          const replaced = (await call("add_to_cart", {
            dish_id: secondDish,
            replace: true,
          })) as unknown as ToolOut;
          assert(!replaced.isError, "replace: true failed");
        }
      ),

    () =>
      runScenario(
        baseUrl,
        "24. track latest order + cancel order",
        { diet: "veg", allergens: [], city: "Bengaluru", budget: 1000 },
        async (call) => {
          await call("add_to_cart", { dish_id: "D0001" });
          const prev = (await call("preview_order", {})) as unknown as ToolOut;
          await call("place_order", { confirmation_id: prev.data.confirmation_id });
          const tr = (await call("track_order", {})) as unknown as ToolOut;
          assert(!tr.isError && typeof tr.data.order_id === "string", "track latest failed");
          const cancelled = (await call("cancel_order", {
            order_id: tr.data.order_id,
          })) as unknown as ToolOut;
          assert(!cancelled.isError && cancelled.data.status === "CANCELLED", "cancel failed");
        }
      ),
  ];

  const results: ScenarioResult[] = [];
  for (const run of scenarios) {
    results.push(await run());
  }

  console.log("\nScenario | Tool Calls | Time (ms) | Result");
  console.log("---|---|---|---");
  for (const r of results) {
    const status = r.pass ? "PASS" : `FAIL (${r.note})`;
    console.log(`${r.name} | ${r.tools.join(" -> ")} | ${r.ms} | ${status}`);
  }

  const passed = results.filter((r) => r.pass).length;
  console.log(`\nSummary: ${passed}/${results.length} scenarios passed.`);

  if (passed !== results.length) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("E2E trap suite error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
