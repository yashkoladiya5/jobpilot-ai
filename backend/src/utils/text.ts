/**
 * Shared plain-text analysis helpers used by resume, cover letter, and
 * job-description services (word stats, sentence splitting, term frequency).
 */

/** Sentences ending in a known abbreviation/title that should not be split. */
const NOT_SENTENCE_BOUNDARY =
  /\b(?:e\.g|i\.e|etc|Mr|Mrs|Ms|Dr|Prof|Jr|Sr|vs|St|Inc|Ltd)\.$/i;

/**
 * Common English stop words. Hoisted so `termFrequency` does not rebuild the
 * set on every call — it runs once per analysed resume or job description.
 */
const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "your", "you", "are",
  "have", "has", "will", "our", "we", "be", "of", "to", "in", "on", "at", "as",
  "a", "an", "is", "it", "its", "by", "or", "not", "but", "can", "all", "their",
  "they", "was", "were", "been", "being", "more", "than", "also", "into", "when",
]);

export const countWords = (text: string): number => {
  if (!text) return 0;
  return text.split(/\s+/).filter(Boolean).length;
};

export const splitSentences = (text: string): string[] => {
  if (!text) return [];
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    // Re-join fragments that were cut right after an abbreviation dot
    // (e.g. "Dr." or "e.g."), which are not real sentence boundaries.
    .reduce<string[]>((sentences, fragment) => {
      const previous = sentences[sentences.length - 1];
      if (previous !== undefined && NOT_SENTENCE_BOUNDARY.test(previous)) {
        sentences[sentences.length - 1] = `${previous} ${fragment}`;
      } else {
        sentences.push(fragment);
      }
      return sentences;
    }, []);
};

export const termFrequency = (text: string, limit = 10): { term: string; count: number }[] => {
  const counts = new Map<string, number>();
  if (text) {
    for (const raw of text.toLowerCase().split(/[^a-z0-9+#.-]+/)) {
      // Trim punctuation that only belongs between words ("node.js." should
      // count as "node.js", while "...and..." must count as "and").
      const term = raw.replace(/^[.\-+#]+|[.\-+#]+$/g, "");
      if (term.length < 3 || STOP_WORDS.has(term)) continue;
      // Skip pure numbers/punctuation: they carry no keyword signal.
      if (!/[a-z]/.test(term)) continue;
      counts.set(term, (counts.get(term) ?? 0) + 1);
    }
  }

  // Negative or non-finite limits previously slipped through `slice`
  // (e.g. -1 dropped one entry instead of capping the list); clamp to [0, ∞).
  const max = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 0;

  return Array.from(counts.entries())
    .map(([term, count]) => ({ term, count }))
    .sort((a, b) => b.count - a.count || a.term.localeCompare(b.term))
    .slice(0, max);
};

export const averageSentenceLength = (text: string): number => {
  const sentences = splitSentences(text);
  if (sentences.length === 0) return 0;
  const total = sentences.reduce((sum, s) => sum + countWords(s), 0);
  return Math.round((total / sentences.length) * 10) / 10;
};

/**
 * Truncates `text` to at most `maxWords` words, appending `suffix` when
 * anything was cut. Negative or non-finite limits return the suffix-less
 * empty string. Useful for fitting free text into fixed-size AI prompts.
 */
export const truncateWords = (text: string, maxWords: number, suffix = "…"): string => {
  if (!text) return "";
  const max = Number.isFinite(maxWords) ? Math.max(0, Math.floor(maxWords)) : 0;
  if (max === 0) return "";

  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= max) return words.join(" ");
  return `${words.slice(0, max).join(" ")}${suffix}`;
};

/** Collapses all whitespace runs (including non-breaking spaces) into single spaces. */
export const normalizeWhitespace = (text: string): string =>
  text.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

/** Removes HTML tags and common entities so AI prompts receive plain text. */
export const stripHtml = (text: string): string =>
  text
    // Drop script/style bodies first; removing only the tags would leave raw
    // JavaScript or CSS in the prompt.
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();

/** True when the text contains at least one of the given terms (case-insensitive). */
export const containsAnyTerm = (text: string, terms: readonly string[]): boolean => {
  if (!text) return false;
  const haystack = text.toLowerCase();
  return terms.some((term) => term.trim() !== "" && haystack.includes(term.trim().toLowerCase()));
};

/**
 * Collapses a free-text value (e.g. notes or a summary) into a single-line
 * preview no longer than `maxLength` characters, trimming a trailing partial
 * word so previews never cut mid-token. Returns an empty string for blank
 * input; non-finite lengths fall back to a 140-character default.
 */
export const toSingleLinePreview = (text: string, maxLength = 140): string => {
  if (!text) return "";
  const max = Number.isFinite(maxLength) && maxLength > 0 ? Math.floor(maxLength) : 140;
  const normalized = normalizeWhitespace(text);
  if (normalized.length <= max) return normalized;
  const clipped = normalized.slice(0, max - 1);
  const lastSpace = clipped.lastIndexOf(" ");
  const body = lastSpace > max * 0.5 ? clipped.slice(0, lastSpace) : clipped;
  return `${body.trimEnd()}…`;
};

/** Returns true when the trimmed text is empty or whitespace-only. */
export const isBlank = (text: string | null | undefined): boolean =>
  typeof text !== "string" || text.trim().length === 0;

/**
 * Returns `value` if present and not over `maxLength` characters, otherwise
 * `fallback`. Useful for deriving a headline from optional AI copy without
 * hard strings breaking the layout.
 */
export const firstNonBlank = (...values: readonly (string | null | undefined)[]): string => {
  for (const value of values) {
    if (!isBlank(value)) return (value as string).trim();
  }
  return "";
};
