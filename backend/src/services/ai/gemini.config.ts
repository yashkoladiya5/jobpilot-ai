import dotenv from 'dotenv';
import { HarmBlockThreshold, HarmCategory } from '@google/generative-ai';
dotenv.config();

const envInt = (value: string | undefined, fallback: number, min = 1): number => {
  const raw = (value ?? '').trim();
  if (raw.length === 0) return fallback;
  // Strict full-string parse: "12abc" must not silently become 12.
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed >= min ? parsed : fallback;
};

/** Parses a finite float env value, falling back when out of [min, max]. */
const envFloat = (
  value: string | undefined,
  fallback: number,
  min: number,
  max: number
): number => {
  const raw = (value ?? '').trim();
  if (raw.length === 0) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
};

const DEFAULT_MODEL = 'gemini-2.0-flash';

export const geminiConfig = {
  // Trim once at the source so a key copy-pasted with a trailing newline does
  // not produce confusing 401s.
  apiKey: (process.env.GEMINI_API_KEY || '').trim(),
  // Model and token budget are env-tunable so deployments can switch models
  // without a rebuild. A blank GEMINI_MODEL falls back to the default model.
  model: (process.env.GEMINI_MODEL || '').trim() || DEFAULT_MODEL,
  maxInputWords: envInt(process.env.GEMINI_MAX_INPUT_WORDS, 4000),
  generationConfig: {
    temperature: envFloat(process.env.GEMINI_TEMPERATURE, 0.2, 0, 2),
    topP: envFloat(process.env.GEMINI_TOP_P, 0.8, 0, 1),
    topK: envInt(process.env.GEMINI_TOP_K, 40),
    maxOutputTokens: envInt(process.env.GEMINI_MAX_OUTPUT_TOKENS, 8192),
  },
  safetySettings: [
    { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
  ],
  // Zero is a valid retry budget (single attempt, no retries).
  maxRetries: envInt(process.env.GEMINI_MAX_RETRIES, 2, 0),
  retryDelayMs: envInt(process.env.GEMINI_RETRY_DELAY_MS, 1000),
  timeoutMs: envInt(process.env.GEMINI_TIMEOUT_MS, 30000),
};

/** True when a Gemini API key is configured; callers can fail fast. */
export const isGeminiConfigured = (): boolean => geminiConfig.apiKey.length > 0;
