# Twiggy Genie Eval Results (2026-12-24T16:37:37.550Z)

- **Target:** `http://127.0.0.1:3005`
- **Commit:** `9b28a5d`
- **Dataset:** `evals/hinglish.json` (10 intents)
- **Task success:** **10/10 (100%)**
- **Constraint violations (diet/allergen/budget/unconfirmed):** **0**
- **Avg / p95 tool calls:** 2.7 / 7
- **Total model calls:** 6
- **Median / p95 latency:** 6498 ms / 24656 ms
- **Tokens (prompt / completion):** 60976 / 1144
- **Actual cost:** ₹0 (free tier) · **Estimated list-price cost:** $0.007692 ($0.000769/task)
- **Failovers:** 2
- **Provider mix:** {"google:gemini-flash-lite-latest":4,"deterministic:fast-path-confirm":4,"deterministic:fast-path":4,"groq:openai/gpt-oss-120b":1,"groq:qwen/qwen3.8-27b":1}

| ID  | City      | Diet   | Tools | Model Calls | Latency (ms) | Violations | Result | Reason |
| --- | --------- | ------ | ----- | ----------- | ------------ | ---------- | ------ | ------ |
| 1   | Bengaluru | veg    | 4     | 1           | 24563        | 0          | PASS   | -      |
| 2   | Mumbai    | jain   | 7     | 1           | 24656        | 0          | PASS   | -      |
| 3   | Bengaluru | veg    | 0     | 0           | 2167         | 0          | PASS   | -      |
| 4   | Bengaluru | veg    | 0     | 0           | 2145         | 0          | PASS   | -      |
| 5   | Bengaluru | veg    | 0     | 0           | 1980         | 0          | PASS   | -      |
| 6   | Delhi     | veg    | 4     | 1           | 17872        | 0          | PASS   | -      |
| 7   | Bengaluru | veg    | 4     | 1           | 23751        | 0          | PASS   | -      |
| 8   | Bengaluru | veg    | 5     | 1           | 14451        | 0          | PASS   | -      |
| 9   | Chennai   | nonveg | 3     | 1           | 6498         | 0          | PASS   | -      |
| 10  | Hyderabad | veg    | 0     | 0           | 2041         | 0          | PASS   | -      |
