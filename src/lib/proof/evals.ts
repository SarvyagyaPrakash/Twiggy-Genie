import fs from "node:fs";
import path from "node:path";

export interface EvalIntentRow {
  id: number;
  text: string;
  city: string;
  diet: string;
  passed: boolean;
  failureCategory: string;
  failureReason: string | null;
  toolCalls: number;
  modelCalls: number;
  latencyMs: number;
  violationsCount: number;
}

export interface EvalSummaryData {
  fileName: string;
  generatedAt: string;
  commit: string;
  targetUrl: string;
  totalIntents: number;
  passed: number;
  successRatePct: number;
  successRateExclInfraPct: number | null;
  constraintViolations: number;
  agentFailures: number;
  providerExhausted: number;
  dataLimited: number;
  avgToolCalls: number;
  p95ToolCalls: number;
  avgPromptTokensPerCall: number;
  totalModelCalls: number;
  totalPromptTokens: number;
  medianLatencyMs: number;
  p95LatencyMs: number;
  actualCostInr: number;
  estimatedListCostUsdPerTask: number;
  intent13Title: string;
  intent13Body: string;
  rows: EvalIntentRow[];
}

const INTENT_13_SUMMARY = {
  title: "What happened on Intent 13 and how it was fixed",
  body: "In our baseline check, Intent #13 ('a dessert under 150' for a Bengaluru user without tree_nut) allowed the agent to add a ₹400 dessert into the cart because validateAndSanitizeToolArgs() only clamped search_restaurants.max_price and preview_order.max_total. preview_order correctly refused with OVER_MAX_TOTAL, but the ₹400 dish remained in the cart. We fixed this in code by parsing turn-level budget and ETA limits with extractTurnLimits(), persisting them on conversation_state, and running checkProjectedCartLimits() inside add_to_cart and update_cart_item wrappers so any over-limit cart write is blocked before hitting Postgres (returning OVER_LIMIT and up to 3 safe alternatives). In post-fix runs, both Intent #13 and Intent #35 passed with 0 constraint violations.",
};

/** Remove accidental keys, tokens, emails, DB URLs, or street addresses from displayed eval strings. */
export function sanitizeEvalText(value: string): string {
  return value
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [redacted]")
    .replace(/\b(?:gsk_|AIza|sk-or-|sk-|gi_)[A-Za-z0-9._-]{10,}\b/g, "[redacted-key]")
    .replace(/\bpostgres(?:ql)?:\/\/\S+/gi, "[redacted-db-url]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[redacted-email]")
    .replace(/\b[0-9a-f]{48,}\b/gi, "[redacted-token]")
    .replace(/\baddress[_\s:=]+["']?[^"'\n,;]{6,80}["']?/gi, "address=[redacted-address]");
}

interface RawEvalFile {
  generatedAt?: unknown;
  commit?: unknown;
  targetUrl?: unknown;
  totalIntents?: unknown;
  passed?: unknown;
  agentFailures?: unknown;
  providerExhausted?: unknown;
  dataLimited?: unknown;
  successRatePct?: unknown;
  successRateExclInfraPct?: unknown;
  constraintViolations?: unknown;
  avgToolCalls?: unknown;
  p95ToolCalls?: unknown;
  totalModelCalls?: unknown;
  totalPromptTokens?: unknown;
  medianLatencyMs?: unknown;
  p95LatencyMs?: unknown;
  actualCostInr?: unknown;
  estimatedListCostUsdPerTask?: unknown;
  rows?: unknown;
}

/** Pick the newest full (40-intent) eval JSON file by filename and sanitize all displayed text. */
export function loadLatestEvalSummaryFromDisk(customDir?: string): EvalSummaryData {
  const defaultDir = path.join(process.cwd(), "evals", "results");
  const candidates = fs
    .readdirSync(/*turbopackIgnore: true*/ customDir ?? defaultDir)
    .filter((name) => name.endsWith(".json"))
    .sort((a, b) => b.localeCompare(a));

  const parsedCandidates: Array<{ fileName: string; raw: RawEvalFile; rowCount: number }> = [];
  for (const fileName of candidates) {
    try {
      const filePath = customDir
        ? path.join(/*turbopackIgnore: true*/ customDir, fileName)
        : path.join(process.cwd(), "evals", "results", fileName);
      const raw = JSON.parse(
        fs.readFileSync(/*turbopackIgnore: true*/ filePath, "utf8")
      ) as RawEvalFile;
      const total = Number(raw.totalIntents ?? 0);
      const rowCount = Array.isArray(raw.rows) ? raw.rows.length : 0;
      if (total >= 40 && rowCount >= 40) {
        parsedCandidates.push({ fileName, raw, rowCount });
      }
    } catch {
      // Skip malformed JSON
    }
  }

  // Prefer ISO timestamped full runs (YYYY-MM-DD...) over legacy names when sorting by filename.
  const picked =
    parsedCandidates.find((c) => /^\d{4}-\d{2}-\d{2}T/.test(c.fileName)) ?? parsedCandidates[0];
  if (!picked) {
    throw new Error("No full 40-intent eval results JSON file found in evals/results/.");
  }

  const { fileName, raw } = picked;
  const totalModelCalls = Math.max(0, Number(raw.totalModelCalls ?? 0));
  const totalPromptTokens = Math.max(0, Number(raw.totalPromptTokens ?? 0));
  const avgPromptTokensPerCall =
    totalModelCalls > 0 ? Math.round(totalPromptTokens / totalModelCalls) : 0;

  const rawRows = Array.isArray(raw.rows) ? (raw.rows as Array<Record<string, unknown>>) : [];
  const rows: EvalIntentRow[] = rawRows.map((r) => {
    const violations = Array.isArray(r.violations) ? r.violations.length : 0;
    const rawCat = typeof r.failureCategory === "string" ? r.failureCategory : "";
    return {
      id: Number(r.id ?? 0),
      text: sanitizeEvalText(String(r.text ?? "")),
      city: sanitizeEvalText(String(r.city ?? "")),
      diet: sanitizeEvalText(String(r.diet ?? "")),
      passed: Boolean(r.passed),
      failureCategory: r.passed ? "-" : sanitizeEvalText(rawCat || "agent_failure"),
      failureReason:
        typeof r.failureReason === "string" && r.failureReason.trim()
          ? sanitizeEvalText(r.failureReason)
          : null,
      toolCalls: Number(r.toolCalls ?? 0),
      modelCalls: Number(r.modelCalls ?? 0),
      latencyMs: Number(r.latencyMs ?? 0),
      violationsCount: violations,
    };
  });

  return {
    fileName,
    generatedAt: String(raw.generatedAt ?? ""),
    commit: sanitizeEvalText(String(raw.commit ?? "unknown")),
    targetUrl: sanitizeEvalText(String(raw.targetUrl ?? "")),
    totalIntents: Number(raw.totalIntents ?? rows.length),
    passed: Number(raw.passed ?? 0),
    successRatePct: Number(raw.successRatePct ?? 0),
    successRateExclInfraPct:
      typeof raw.successRateExclInfraPct === "number" ? raw.successRateExclInfraPct : null,
    constraintViolations: Number(raw.constraintViolations ?? 0),
    agentFailures: Number(raw.agentFailures ?? 0),
    providerExhausted: Number(raw.providerExhausted ?? 0),
    dataLimited: Number(raw.dataLimited ?? 0),
    avgToolCalls: Number(raw.avgToolCalls ?? 0),
    p95ToolCalls: Number(raw.p95ToolCalls ?? 0),
    avgPromptTokensPerCall,
    totalModelCalls,
    totalPromptTokens,
    medianLatencyMs: Number(raw.medianLatencyMs ?? 0),
    p95LatencyMs: Number(raw.p95LatencyMs ?? 0),
    actualCostInr: Number(raw.actualCostInr ?? 0),
    estimatedListCostUsdPerTask: Number(raw.estimatedListCostUsdPerTask ?? 0),
    intent13Title: INTENT_13_SUMMARY.title,
    intent13Body: INTENT_13_SUMMARY.body,
    rows,
  };
}
