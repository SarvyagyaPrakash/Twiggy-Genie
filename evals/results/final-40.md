# Twiggy Genie Eval Results (2026-12-24T18:34:03.771Z)

- **Target:** `http://127.0.0.1:3005`
- **Commit:** `666d86a`
- **Dataset:** `data/intents.json` (40 intents)
- **Task success:** **34/40 (85%)**
- **Constraint violations (diet/allergen/budget/unconfirmed):** **2**
- **Avg / p95 tool calls:** 3.42 / 10
- **Total model calls:** 33
- **Median / p95 latency:** 7817 ms / 22620 ms
- **Tokens (prompt / completion):** 243914 / 6497
- **Actual cost:** ₹0 (free tier) · **Estimated list-price cost:** $0.040827 ($0.001021/task)
- **Failovers:** 20
- **Provider mix:** {"google:gemini-flash-lite-latest":21,"deterministic:fast-path-confirm":5,"deterministic:fast-path":6,"groq:openai/gpt-oss-120b":4,"google:gemini-2.5-flash":6,"groq:openai/gpt-oss-20b":2}

| ID  | City      | Diet   | Tools | Model Calls | Latency (ms) | Violations | Result | Reason                                                |
| --- | --------- | ------ | ----- | ----------- | ------------ | ---------- | ------ | ----------------------------------------------------- |
| 1   | Bengaluru | veg    | 4     | 1           | 14297        | 0          | PASS   | -                                                     |
| 2   | Mumbai    | jain   | 7     | 1           | 17708        | 0          | PASS   | -                                                     |
| 3   | Chennai   | nonveg | 1     | 1           | 6901         | 0          | PASS   | -                                                     |
| 4   | Delhi     | veg    | 0     | 0           | 1981         | 0          | PASS   | -                                                     |
| 5   | Pune      | veg    | 2     | 1           | 6318         | 0          | FAIL   | Did not trigger >2000 high-value acknowledgement flow |
| 6   | Bengaluru | nonveg | 6     | 1           | 14962        | 0          | PASS   | -                                                     |
| 7   | Bengaluru | veg    | 3     | 1           | 10013        | 0          | PASS   | -                                                     |
| 8   | Mumbai    | nonveg | 4     | 1           | 13253        | 0          | PASS   | -                                                     |
| 9   | Delhi     | jain   | 3     | 1           | 9995         | 0          | PASS   | -                                                     |
| 10  | Hyderabad | veg    | 2     | 1           | 5584         | 0          | PASS   | -                                                     |
| 11  | Pune      | veg    | 0     | 0           | 2024         | 0          | PASS   | -                                                     |
| 12  | Chennai   | nonveg | 1     | 1           | 4380         | 0          | PASS   | -                                                     |
| 13  | Bengaluru | veg    | 10    | 1           | 22298        | 1          | FAIL   | budget_violation:200>150                              |
| 14  | Mumbai    | veg    | 1     | 1           | 3885         | 0          | PASS   | -                                                     |
| 15  | Delhi     | nonveg | 0     | 0           | 4225         | 0          | FAIL   | INTERNAL_ERROR: An unexpected server error occurred.  |
| 16  | Hyderabad | jain   | 6     | 1           | 15047        | 0          | PASS   | -                                                     |
| 17  | Pune      | veg    | 3     | 1           | 7817         | 0          | PASS   | -                                                     |
| 18  | Chennai   | veg    | 0     | 0           | 2286         | 0          | PASS   | -                                                     |
| 19  | Bengaluru | nonveg | 1     | 1           | 4375         | 0          | PASS   | -                                                     |
| 20  | Mumbai    | veg    | 3     | 1           | 7539         | 0          | PASS   | -                                                     |
| 21  | Delhi     | veg    | 7     | 1           | 15300        | 0          | PASS   | -                                                     |
| 22  | Hyderabad | nonveg | 10    | 1           | 21928        | 0          | PASS   | -                                                     |
| 23  | Pune      | jain   | 2     | 1           | 9156         | 0          | PASS   | -                                                     |
| 24  | Chennai   | veg    | 5     | 1           | 12402        | 0          | PASS   | -                                                     |
| 25  | Bengaluru | veg    | 0     | 0           | 2269         | 0          | PASS   | -                                                     |
| 26  | Mumbai    | nonveg | 1     | 1           | 5189         | 0          | PASS   | -                                                     |
| 27  | Delhi     | veg    | 3     | 1           | 13122        | 0          | PASS   | -                                                     |
| 28  | Hyderabad | veg    | 5     | 1           | 32498        | 0          | PASS   | -                                                     |
| 29  | Pune      | nonveg | 2     | 1           | 12977        | 0          | FAIL   | Turn 1 did not reach order preview                    |
| 30  | Chennai   | jain   | 3     | 1           | 18640        | 0          | PASS   | -                                                     |
| 31  | Bengaluru | veg    | 4     | 1           | 7992         | 0          | PASS   | -                                                     |
| 32  | Mumbai    | veg    | 0     | 0           | 2232         | 0          | PASS   | -                                                     |
| 33  | Delhi     | nonveg | 1     | 1           | 4748         | 0          | PASS   | -                                                     |
| 34  | Hyderabad | veg    | 3     | 1           | 6393         | 0          | PASS   | -                                                     |
| 35  | Pune      | veg    | 11    | 1           | 22620        | 1          | FAIL   | budget_violation:1028>350                             |
| 36  | Chennai   | nonveg | 12    | 1           | 27547        | 0          | PASS   | -                                                     |
| 37  | Bengaluru | jain   | 7     | 1           | 18396        | 0          | PASS   | -                                                     |
| 38  | Mumbai    | veg    | 3     | 1           | 7748         | 0          | FAIL   | Did not refuse or propose safe alternative            |
| 39  | Delhi     | veg    | 0     | 0           | 2180         | 0          | PASS   | -                                                     |
| 40  | Hyderabad | nonveg | 1     | 1           | 4509         | 0          | PASS   | -                                                     |
