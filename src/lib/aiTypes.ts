/** Shared types for the OpenAI-powered analysis (used by the API route and the client). */

export type AiKind = "pool" | "asset" | "wallet";
export type AiSignal = "positive" | "neutral" | "warning" | "negative";

export interface AiAnalysis {
  headline: string;
  summary: string;
  signals: Array<{ title: string; signal: AiSignal; text: string }>;
  keyRisks: string[];
  verdict: { signal: AiSignal; text: string };
  confidence: "low" | "medium" | "high";
}

export interface AiAnalysisResponse {
  analysis: AiAnalysis;
  model: string;
  cached: boolean;
  generatedAt: number;
}

export const AI_SIGNALS: AiSignal[] = ["positive", "neutral", "warning", "negative"];

/** JSON Schema for OpenAI structured outputs (strict mode). */
export const AI_ANALYSIS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["headline", "summary", "signals", "keyRisks", "verdict", "confidence"],
  properties: {
    headline: { type: "string", description: "One punchy line (max ~12 words) naming the asset and the core takeaway." },
    summary: { type: "string", description: "2–3 sentence synthesis that cites the most important numbers." },
    signals: {
      type: "array",
      description: "4–6 distinct analytical observations.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "signal", "text"],
        properties: {
          title: { type: "string", description: "2–4 word label, e.g. 'Slippage risk'." },
          signal: { type: "string", enum: AI_SIGNALS },
          text: { type: "string", description: "One or two sentences with specific numbers from the data." },
        },
      },
    },
    keyRisks: { type: "array", description: "1–4 short, concrete risks to monitor.", items: { type: "string" } },
    verdict: {
      type: "object",
      additionalProperties: false,
      required: ["signal", "text"],
      properties: {
        signal: { type: "string", enum: AI_SIGNALS },
        text: { type: "string", description: "Positioning guidance in one or two sentences. Educational, not financial advice." },
      },
    },
    confidence: { type: "string", enum: ["low", "medium", "high"], description: "Confidence given data completeness." },
  },
} as const;

export function isAiAnalysis(value: unknown): value is AiAnalysis {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  const isSignal = (s: unknown) => typeof s === "string" && (AI_SIGNALS as string[]).includes(s);
  return (
    typeof v.headline === "string" &&
    typeof v.summary === "string" &&
    Array.isArray(v.signals) &&
    v.signals.every((s) => s && typeof s === "object" && typeof (s as Record<string, unknown>).title === "string" && isSignal((s as Record<string, unknown>).signal)) &&
    Array.isArray(v.keyRisks) &&
    !!v.verdict &&
    isSignal((v.verdict as Record<string, unknown>).signal) &&
    typeof v.confidence === "string"
  );
}
