# Twiggy Genie Eval Results (2026-12-24T18:56:19.471Z)

- **Target:** `http://127.0.0.1:3005`
- **Commit:** `666d86a`
- **Dataset:** `data/intents.json` (40 intents)
- **Task success:** **37/40 (92.5%)**
- **Constraint violations (diet/allergen/budget/unconfirmed):** **0**
- **Avg / p95 tool calls:** 2.42 / 4
- **Total model calls:** 34
- **Median / p95 latency:** 9696 ms / 19440 ms
- **Tokens (prompt / completion):** 264021 / 3028
- **Actual cost:** ₹0 (free tier) · **Estimated list-price cost:** $0.027613 ($0.00069/task)
- **Failovers:** 0
- **Provider mix:** {"google:gemini-flash-lite-latest":34,"deterministic:fast-path-confirm":5,"deterministic:fast-path":6}

| ID  | City      | Diet   | Tools | Model Calls | Latency (ms) | Violations | Result | Reason                                                |
| --- | --------- | ------ | ----- | ----------- | ------------ | ---------- | ------ | ----------------------------------------------------- |
| 1   | Bengaluru | veg    | 4     | 1           | 14983        | 0          | PASS   | -                                                     |
| 2   | Mumbai    | jain   | 7     | 1           | 18626        | 0          | PASS   | -                                                     |
| 3   | Chennai   | nonveg | 1     | 1           | 5892         | 0          | PASS   | -                                                     |
| 4   | Delhi     | veg    | 0     | 0           | 2030         | 0          | PASS   | -                                                     |
| 5   | Pune      | veg    | 2     | 1           | 6878         | 0          | FAIL   | Did not trigger >2000 high-value acknowledgement flow |
| 6   | Bengaluru | nonveg | 3     | 1           | 8285         | 0          | PASS   | -                                                     |
| 7   | Bengaluru | veg    | 5     | 1           | 14981        | 0          | PASS   | -                                                     |
| 8   | Mumbai    | nonveg | 4     | 1           | 14357        | 0          | PASS   | -                                                     |
| 9   | Delhi     | jain   | 3     | 1           | 10555        | 0          | PASS   | -                                                     |
| 10  | Hyderabad | veg    | 4     | 1           | 11224        | 0          | PASS   | -                                                     |
| 11  | Pune      | veg    | 0     | 0           | 2244         | 0          | PASS   | -                                                     |
| 12  | Chennai   | nonveg | 1     | 1           | 6715         | 0          | PASS   | -                                                     |
| 13  | Bengaluru | veg    | 3     | 1           | 12742        | 0          | PASS   | -                                                     |
| 14  | Mumbai    | veg    | 3     | 1           | 13013        | 0          | PASS   | -                                                     |
| 15  | Delhi     | nonveg | 3     | 1           | 17880        | 0          | FAIL   | Turn 1 did not reach order preview                    |
| 16  | Hyderabad | jain   | 3     | 1           | 10917        | 0          | PASS   | -                                                     |
| 17  | Pune      | veg    | 4     | 1           | 10212        | 0          | PASS   | -                                                     |
| 18  | Chennai   | veg    | 0     | 0           | 2243         | 0          | PASS   | -                                                     |
| 19  | Bengaluru | nonveg | 1     | 1           | 4350         | 0          | PASS   | -                                                     |
| 20  | Mumbai    | veg    | 1     | 1           | 4316         | 0          | PASS   | -                                                     |
| 21  | Delhi     | veg    | 4     | 1           | 10920        | 0          | PASS   | -                                                     |
| 22  | Hyderabad | nonveg | 4     | 1           | 17727        | 0          | PASS   | -                                                     |
| 23  | Pune      | jain   | 3     | 1           | 12650        | 0          | PASS   | -                                                     |
| 24  | Chennai   | veg    | 1     | 1           | 4362         | 0          | PASS   | -                                                     |
| 25  | Bengaluru | veg    | 0     | 0           | 2022         | 0          | PASS   | -                                                     |
| 26  | Mumbai    | nonveg | 1     | 1           | 6110         | 0          | PASS   | -                                                     |
| 27  | Delhi     | veg    | 3     | 1           | 9696         | 0          | PASS   | -                                                     |
| 28  | Hyderabad | veg    | 3     | 1           | 10719        | 0          | PASS   | -                                                     |
| 29  | Pune      | nonveg | 2     | 1           | 8018         | 0          | FAIL   | Turn 1 did not reach order preview                    |
| 30  | Chennai   | jain   | 3     | 1           | 16244        | 0          | PASS   | -                                                     |
| 31  | Bengaluru | veg    | 3     | 1           | 7507         | 0          | PASS   | -                                                     |
| 32  | Mumbai    | veg    | 0     | 0           | 2043         | 0          | PASS   | -                                                     |
| 33  | Delhi     | nonveg | 1     | 1           | 4894         | 0          | PASS   | -                                                     |
| 34  | Hyderabad | veg    | 1     | 1           | 7896         | 0          | PASS   | -                                                     |
| 35  | Pune      | veg    | 4     | 1           | 22299        | 0          | PASS   | -                                                     |
| 36  | Chennai   | nonveg | 4     | 1           | 25189        | 0          | PASS   | -                                                     |
| 37  | Bengaluru | jain   | 3     | 1           | 19440        | 0          | PASS   | -                                                     |
| 38  | Mumbai    | veg    | 4     | 1           | 14808        | 0          | PASS   | -                                                     |
| 39  | Delhi     | veg    | 0     | 0           | 2213         | 0          | PASS   | -                                                     |
| 40  | Hyderabad | nonveg | 1     | 1           | 8473         | 0          | PASS   | -                                                     |
