# Twiggy Genie Eval Results (2026-12-23T18:28:11.577Z)

- **Target:** `http://127.0.0.1:3117`
- **Commit:** `3c65151`
- **Dataset:** `data/intents.json` (13 intents)
- **Task success:** **8/13 (61.5%)**
- **Constraint violations (diet/allergen/budget/unconfirmed):** **0**
- **Avg / p95 tool calls:** 4.46 / 17
- **Total model calls:** 8
- **Median / p95 latency:** 21071 ms / 65369 ms
- **Tokens (prompt / completion):** 111595 / 1818
- **Actual cost:** ₹0 (free tier) · **Estimated list-price cost:** $0.014361 ($0.001105/task)
- **Failovers:** 6
- **Provider mix:** {"google:gemini-flash-lite-latest":6,"deterministic:fast-path-confirm":3,"deterministic:fast-path":1,"google:gemini-2.5-flash":1,"groq:openai/gpt-oss-20b":1}

| ID  | City      | Diet   | Tools | Model Calls | Latency (ms) | Violations | Result | Reason                                                |
| --- | --------- | ------ | ----- | ----------- | ------------ | ---------- | ------ | ----------------------------------------------------- |
| 1   | Bengaluru | veg    | 6     | 1           | 33831        | 0          | PASS   | -                                                     |
| 2   | Mumbai    | jain   | 7     | 1           | 48119        | 0          | PASS   | -                                                     |
| 3   | Chennai   | nonveg | 2     | 1           | 21071        | 0          | PASS   | -                                                     |
| 4   | Delhi     | veg    | 0     | 0           | 2994         | 0          | PASS   | -                                                     |
| 5   | Pune      | veg    | 5     | 1           | 16843        | 0          | FAIL   | Did not trigger >2000 high-value acknowledgement flow |
| 6   | Bengaluru | nonveg | 8     | 1           | 49958        | 0          | PASS   | -                                                     |
| 7   | Bengaluru | veg    | 3     | 1           | 23072        | 0          | PASS   | -                                                     |
| 8   | Mumbai    | nonveg | 17    | 1           | 65369        | 0          | PASS   | -                                                     |
| 9   | Delhi     | jain   | 10    | 1           | 24292        | 0          | PASS   | -                                                     |
| 10  | Hyderabad | veg    | 0     | 0           | 1499         | 0          | FAIL   | INTERNAL_ERROR: An unexpected server error occurred.  |
| 11  | Pune      | veg    | 0     | 0           | 1466         | 0          | FAIL   | INTERNAL_ERROR: An unexpected server error occurred.  |
| 12  | Chennai   | nonveg | 0     | 0           | 1624         | 0          | FAIL   | INTERNAL_ERROR: An unexpected server error occurred.  |
| 13  | Bengaluru | veg    | 0     | 0           | 1257         | 0          | FAIL   | INTERNAL_ERROR: An unexpected server error occurred.  |
