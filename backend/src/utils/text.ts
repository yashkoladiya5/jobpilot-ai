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
  const cleaned = text.replace(/[\u200b-\u200d\ufeff]/g, " ");
  return cleaned.split(/\s+/).filter(Boolean).length;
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
      // Trim leading separators and trailing dots/dashes ("node.js." -> "node.js",
      // "...and..." -> "and") while preserving meaningful trailing symbols in
      // skill names such as "c++", "c#", and "f#".
      const term = raw.replace(/^[.\-+#]+/, "").replace(/[.\-]+$/, "");
      if (term.length < 2 || STOP_WORDS.has(term)) continue;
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
  if (words.length === 0) return "";
  if (words.length <= max) return text;
  return `${words.slice(0, max).join(" ")}${suffix}`;
};

/** Collapses all whitespace runs (including non-breaking spaces) into single spaces. */
export const normalizeWhitespace = (text: string): string =>
  text.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

/** Removes C0/C1 control characters while keeping tabs and line breaks. */
export const stripControlChars = (text: string): string =>
  text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, "");

/**
 * Unicode-normalizes text and collapses zero-width characters plus whitespace
 * so stored and compared copy uses one canonical form.
 */
export const normalizeText = (text: string): string =>
  normalizeWhitespace(
    stripControlChars(text.normalize("NFC").replace(/[\u200b-\u200d\ufeff]/g, ""))
  );

/**
 * Truncates `text` to at most `maxLength` Unicode code points, so surrogate
 * pairs (emoji, astral scripts) are never split in half. The suffix counts
 * toward the limit; non-finite or zero lengths return an empty string.
 */
export const truncateText = (text: string, maxLength: number, suffix = "…"): string => {
  if (!text) return "";
  const max = Number.isFinite(maxLength) ? Math.max(0, Math.floor(maxLength)) : 0;
  if (max === 0) return "";
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  const suffixChars = Array.from(suffix);
  if (suffixChars.length >= max) return chars.slice(0, max).join("");
  return `${chars.slice(0, max - suffixChars.length).join("")}${suffix}`;
};

/** Builds a lowercase URL-safe slug (ASCII letters/digits, single dashes). */
export const slugify = (text: string, maxLength = 80): string => {
  if (!text) return "";
  const max = Number.isFinite(maxLength) && maxLength > 0 ? Math.floor(maxLength) : 80;
  const slug = text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug.length <= max) return slug;
  return slug.slice(0, max).replace(/-+$/g, "");
};

const TITLE_MINOR_WORDS = new Set([
  "a", "an", "and", "as", "at", "but", "by", "for", "in", "nor", "of", "on",
  "or", "per", "the", "to", "via", "vs",
]);

/** Title-cases a phrase, keeping minor words lowercase unless first or last. */
export const toTitleCase = (text: string): string => {
  const words = normalizeWhitespace(text).split(" ").filter(Boolean);
  return words
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (index > 0 && index < words.length - 1 && TITLE_MINOR_WORDS.has(lower)) {
        return lower;
      }
      return lower.replace(
        /(^|[-/])([a-z])/g,
        (_match, separator: string, letter: string) => `${separator}${letter.toUpperCase()}`
      );
    })
    .join(" ");
};

/** Decodes a numeric character reference, leaving out-of-range codes intact. */
const decodeNumericEntity = (match: string, decimal: string, hex?: string): string => {
  const parsed = Number.parseInt(hex ?? decimal, hex ? 16 : 10);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 0x10ffff) return match;
  // Surrogate code points are not valid Unicode scalar values; fromCodePoint
  // would happily return a lone surrogate that corrupts downstream encoding.
  if (parsed >= 0xd800 && parsed <= 0xdfff) return match;
  try {
    return String.fromCodePoint(parsed);
  } catch {
    return match;
  }
};

/** Removes HTML tags and common entities so AI prompts receive plain text. */
export const stripHtml = (text: string): string =>
  text
    // Drop script/style bodies first; removing only the tags would leave raw
    // JavaScript or CSS in the prompt. An unclosed block runs to end of input.
    .replace(/<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/&hellip;/gi, "…")
    .replace(/&lsquo;/gi, "‘")
    .replace(/&rsquo;/gi, "’")
    .replace(/&ldquo;/gi, "“")
    .replace(/&rdquo;/gi, "”")
    .replace(/&copy;/gi, "©")
    .replace(/&reg;/gi, "®")
    .replace(/&trade;/gi, "™")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (match, hex: string) =>
      decodeNumericEntity(match, "", hex)
    )
    .replace(/&#(\d+);/g, (match, decimal: string) =>
      decodeNumericEntity(match, decimal)
    )
    // Decode ampersands last so "&amp;lt;" becomes "&lt;" (one level of
    // decoding), never "<" and never a second round of entity expansion.
    .replace(/&amp;/gi, "&")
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
  const chars = Array.from(normalized);
  if (chars.length <= max) return normalized;
  const clipped = chars.slice(0, max - 1);
  let lastSpace = -1;
  for (let index = clipped.length - 1; index >= 0; index -= 1) {
    if (clipped[index] === " ") {
      lastSpace = index;
      break;
    }
  }
  const body =
    lastSpace > clipped.length * 0.5
      ? clipped.slice(0, lastSpace).join("")
      : clipped.join("");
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

/**
 * Builds up to two uppercase initials from a person's display name.
 * Falls back to "?" when the name contains no letters or numbers.
 */
const LETTER_OR_NUMBER = /[\p{L}\p{N}]/u;

export const initialsFromName = (name: unknown): string => {
  if (typeof name !== "string") return "?";
  const initials = name
    .trim()
    .split(/\s+/)
    .map((part) => Array.from(part).find((char) => LETTER_OR_NUMBER.test(char)) ?? "")
    .filter((initial) => initial.length > 0);
  if (initials.length === 0) return "?";
  const first = initials[0];
  const last = initials.length > 1 ? initials[initials.length - 1] : "";
  return `${first}${last}`.toUpperCase();
};

/** Pluralizes a noun for simple count copy: 1 application, 2 applications. */
export const pluralize = (
  count: number,
  singular: string,
  plural = `${singular}s`,
): string => `${count} ${count === 1 ? singular : plural}`;

/**
 * Estimated reading time in whole minutes at `wordsPerMinute` (default 200).
 * Empty text reads as 0; any non-empty text reads as at least 1 minute so
 * generated cover letters never advertise a "0 min read".
 */
export const readingTimeMinutes = (text: string, wordsPerMinute = 200): number => {
  if (isBlank(text)) return 0;
  const rate = Number.isFinite(wordsPerMinute) && wordsPerMinute > 0 ? wordsPerMinute : 200;
  return Math.max(1, Math.ceil(countWords(text) / rate));
};
