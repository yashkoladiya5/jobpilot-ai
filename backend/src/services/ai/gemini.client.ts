import { GoogleGenerativeAI } from '@google/generative-ai';
import { ZodError } from 'zod';
import { geminiConfig, isGeminiConfigured } from './gemini.config';
import { logger } from '../../utils/logger';
import { ApiError } from '../../utils/ApiError';

interface GeminiResponse<T> {
  success: boolean;
  data?: T;
  rawResponse?: string;
  error?: string;
  /** True when the failure looks transient (rate limit, timeout, 5xx/network). */
  retryable?: boolean;
}

/**
 * Classifies a Gemini/transport error as transient so we only retry failures a
 * second attempt could plausibly fix. Network blips, 429 rate limits, timeouts,
 * and 5xx upstream errors are retryable; auth/quota and 4xx are not.
 */
export const isTransientGeminiError = (message: string): boolean => {
  const text = message.toLowerCase();
  // Match status codes as standalone numbers so a token count like "1500"
  // or "5000 records" is not mistaken for an HTTP 500 response.
  if (/\b(?:429|5\d{2})\b/.test(text)) return true;
  const transientMarkers = [
    'timeout',
    'timed out',
    'econnreset',
    'etimedout',
    'econnrefused',
    'enotfound',
    'eai_again',
    'socket hang up',
    'network',
    'fetch failed',
    'rate limit',
    'overloaded',
    'unavailable',
    'internal',
    'deadline exceeded',
  ];
  return transientMarkers.some((marker) => text.includes(marker));
};

/**
 * Wraps a raw model response in the JSON shape stored on analysis records.
 */
export const toRawResponseJson = (rawResponse?: string): { text: string } | undefined =>
  rawResponse ? { text: rawResponse } : undefined;

/**
 * Truncates oversized prompts so long free-text inputs stay economical. The
 * limit is applied in code points so an emoji or astral character at the cut
 * point is never split into a lone surrogate.
 */
const truncatePrompt = (prompt: string, maxChars = 120_000): string => {
  const chars = Array.from(prompt);
  if (chars.length <= maxChars) return prompt;
  return `${chars.slice(0, maxChars).join("")}\n\n[Input truncated due to length]`;
};

export async function generateStructuredResponse<T>(
  prompt: string,
  schema: { parse: (data: unknown) => T },
  retries = geminiConfig.maxRetries
): Promise<GeminiResponse<T>> {
  if (!isGeminiConfigured()) {
    return { success: false, error: 'GEMINI_API_KEY is not configured' };
  }

  const effectivePrompt = truncatePrompt(prompt);
  // Normalize the retry budget so a NaN/negative caller value still runs the
  // first attempt, and cap it so one request cannot burn an unbounded budget.
  const safeRetries = Number.isFinite(retries)
    ? Math.min(5, Math.max(0, Math.floor(retries)))
    : Math.min(5, Math.max(0, geminiConfig.maxRetries));

  let lastError: string = '';

  for (let attempt = 0; attempt <= safeRetries; attempt++) {
    try {
      const model = getModel();

      const startTime = Date.now();
      logger.info(`[Gemini] Sending prompt (Attempt ${attempt + 1}/${safeRetries + 1})...`);

      const result = await withTimeout(
        model.generateContent(effectivePrompt),
        geminiConfig.timeoutMs
      );
      const response = result.response;
      const blockedReason = response.promptFeedback?.blockReason;
      if (blockedReason) {
        return {
          success: false,
          error: `Gemini blocked the request (${blockedReason})`,
          rawResponse: '',
        };
      }
      const text = response.text();

      if (!text || text.trim().length === 0) {
        lastError = 'Gemini returned an empty response';
        if (attempt < safeRetries) {
          await delay(geminiConfig.retryDelayMs * (attempt + 1));
          continue;
        }
        return { success: false, error: lastError, rawResponse: text, retryable: true };
      }

      const duration = Date.now() - startTime;
      logger.info(`[Gemini] Received response in ${duration}ms. Tokens used: ~${Math.round(text.length / 4)}`);

      // Extract JSON from response (handle markdown code blocks)
      const jsonStr = extractJson(text);
      if (!jsonStr) {
        lastError = 'No JSON found in Gemini response';
        if (attempt < safeRetries) {
          await delay(geminiConfig.retryDelayMs * (attempt + 1));
          continue;
        }
        return { success: false, error: lastError, rawResponse: text, retryable: true };
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(jsonStr);
      } catch {
        // A truncated or slightly malformed object is worth one more
        // generation attempt rather than a hard failure.
        lastError = 'Gemini returned malformed JSON';
        if (attempt < safeRetries) {
          await delay(geminiConfig.retryDelayMs * (attempt + 1));
          continue;
        }
        return { success: false, error: lastError, rawResponse: text, retryable: true };
      }
      const validated = schema.parse(parsed);
      return { success: true, data: validated, rawResponse: text };
    } catch (error: unknown) {
      // A schema validation failure means the model output is malformed;
      // retrying identical input would produce the same failure, so bail out.
      if (error instanceof ZodError) {
        return {
          success: false,
          error: `Gemini response failed schema validation: ${error.issues
            .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
            .join('; ')}`,
        };
      }
      lastError = error instanceof Error ? error.message : 'Unknown Gemini error';
      const transient = isTransientGeminiError(lastError);
      // Only retry failures that a fresh attempt could plausibly resolve; a
      // permanent 4xx/auth error would just burn the retry budget.
      if (transient && attempt < safeRetries) {
        logger.warn(
          `[Gemini] Transient error on attempt ${attempt + 1}: ${lastError}. Retrying...`
        );
        await delay(geminiConfig.retryDelayMs * (attempt + 1));
        continue;
      }
      return { success: false, error: lastError, retryable: transient };
    }
  }

  return { success: false, error: lastError, retryable: isTransientGeminiError(lastError) };
}

let cachedGenAI: GoogleGenerativeAI | undefined;

function getModel() {
  cachedGenAI ??= new GoogleGenerativeAI(geminiConfig.apiKey);
  return cachedGenAI.getGenerativeModel({
    model: geminiConfig.model,
    generationConfig: geminiConfig.generationConfig,
    safetySettings: geminiConfig.safetySettings,
  });
}

/**
 * Generates plain text content for a prompt without structured JSON parsing.
 * Throws if the GEMINI_API_KEY is not configured.
 */
export async function generateText(prompt: string): Promise<string> {
  if (!isGeminiConfigured()) {
    throw ApiError.internal("GEMINI_API_KEY is not configured");
  }

  const model = getModel();
  const result = await withTimeout(
    model.generateContent(truncatePrompt(prompt)),
    geminiConfig.timeoutMs
  );
  return result.response.text();
}

/**
 * Aborts a Gemini request that exceeds the configured timeout. The SDK does
 * not expose a first-class abort here, so the losing promise is ignored, but
 * callers stop waiting and the read timeout is no longer dead configuration.
 */
function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return promise;
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Gemini request timed out after ${timeoutMs}ms`)),
      timeoutMs
    );
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/**
 * Extracts the first JSON object from a model response: prefers a fenced
 * code block, then falls back to the first balanced {...} span so trailing
 * prose never breaks the parse. Exported for unit testing.
 */
export function extractJson(text: string): string | null {
  // Prefer a fenced block that actually contains parseable JSON. The model
  // sometimes emits an explanatory code block (e.g. a shell snippet) before
  // the real JSON block; returning the first fence blindly broke parsing.
  const fences = Array.from(text.matchAll(/```\s*(?:json)?\s*([\s\S]*?)```/gi));
  for (const fence of fences) {
    const candidate = fence[1].trim();
    if (!candidate) continue;
    try {
      JSON.parse(candidate);
      return candidate;
    } catch {
      // Not JSON; keep scanning later fences / prose.
    }
  }
  // Find the first balanced JSON object. A naive /{[\s\S]*}/ would greedily
  // swallow any trailing prose after the closing brace, breaking parse.
  const start = text.indexOf("{");
  if (start !== -1) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === "{") {
        depth++;
      } else if (ch === "}") {
        depth--;
        if (depth === 0) {
          return text.slice(start, i + 1);
        }
      }
    }
  }
  // Preserve the legacy contract: a response that only contains an empty or
  // malformed fence returns its raw (trimmed) contents rather than null.
  if (fences.length > 0) {
    return fences[0][1].trim();
  }
  return null;
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
