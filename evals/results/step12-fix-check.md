# Twiggy Genie Eval Results (2026-12-24T18:41:37.079Z)

- **Target:** `http://127.0.0.1:3005`
- **Commit:** `666d86a`
- **Dataset:** `data/intents.json` (4 intents)
- **Task success:** **3/4 (75%)**
- **Constraint violations (diet/allergen/budget/unconfirmed):** **0**
- **Avg / p95 tool calls:** 3.75 / 4
- **Total model calls:** 4
- **Median / p95 latency:** 17225 ms / 17645 ms
- **Tokens (prompt / completion):** 42454 / 442
- **Actual cost:** ₹0 (free tier) · **Estimated list-price cost:** $0.004422 ($0.001106/task)
- **Failovers:** 0
- **Provider mix:** {"google:gemini-flash-lite-latest":4}

| ID  | City      | Diet   | Tools | Model Calls | Latency (ms) | Violations | Result | Reason                             |
| --- | --------- | ------ | ----- | ----------- | ------------ | ---------- | ------ | ---------------------------------- |
| 13  | Bengaluru | veg    | 3     | 1           | 17225        | 0          | PASS   | -                                  |
| 15  | Delhi     | nonveg | 4     | 1           | 17383        | 0          | FAIL   | Turn 1 did not reach order preview |
| 35  | Pune      | veg    | 4     | 1           | 17645        | 0          | PASS   | -                                  |
| 38  | Mumbai    | veg    | 4     | 1           | 9086         | 0          | PASS   | -                                  |
