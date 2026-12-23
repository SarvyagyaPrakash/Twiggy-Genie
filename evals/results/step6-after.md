# Twiggy Genie Eval Results (2026-12-23T18:36:11.514Z)

- **Target:** `http://127.0.0.1:3120`
- **Commit:** `3c65151`
- **Dataset:** `data/intents.json` (13 intents)
- **Task success:** **12/13 (92.3%)**
- **Constraint violations (diet/allergen/budget/unconfirmed):** **0**
- **Avg / p95 tool calls:** 2.46 / 7
- **Total model calls:** 11
- **Median / p95 latency:** 17838 ms / 37902 ms
- **Tokens (prompt / completion):** 83548 / 1066
- **Actual cost:** ₹0 (free tier) · **Estimated list-price cost:** $0.008781 ($0.000675/task)
- **Failovers:** 0
- **Provider mix:** {"google:gemini-flash-lite-latest":11,"deterministic:fast-path-confirm":3,"deterministic:fast-path":2}

| ID  | City      | Diet   | Tools | Model Calls | Latency (ms) | Violations | Result | Reason                                                |
| --- | --------- | ------ | ----- | ----------- | ------------ | ---------- | ------ | ----------------------------------------------------- |
| 1   | Bengaluru | veg    | 4     | 1           | 22519        | 0          | PASS   | -                                                     |
| 2   | Mumbai    | jain   | 7     | 1           | 37902        | 0          | PASS   | -                                                     |
| 3   | Chennai   | nonveg | 1     | 1           | 9866         | 0          | PASS   | -                                                     |
| 4   | Delhi     | veg    | 0     | 0           | 3237         | 0          | PASS   | -                                                     |
| 5   | Pune      | veg    | 2     | 1           | 20063        | 0          | FAIL   | Did not trigger >2000 high-value acknowledgement flow |
| 6   | Bengaluru | nonveg | 3     | 1           | 23802        | 0          | PASS   | -                                                     |
| 7   | Bengaluru | veg    | 3     | 1           | 17838        | 0          | PASS   | -                                                     |
| 8   | Mumbai    | nonveg | 4     | 1           | 33340        | 0          | PASS   | -                                                     |
| 9   | Delhi     | jain   | 3     | 1           | 17597        | 0          | PASS   | -                                                     |
| 10  | Hyderabad | veg    | 1     | 1           | 11620        | 0          | PASS   | -                                                     |
| 11  | Pune      | veg    | 0     | 0           | 2878         | 0          | PASS   | -                                                     |
| 12  | Chennai   | nonveg | 1     | 1           | 17984        | 0          | PASS   | -                                                     |
| 13  | Bengaluru | veg    | 3     | 1           | 16293        | 0          | PASS   | -                                                     |
