/**
 * Parses salary figures from free-text ranges such as "$120k - $150k",
 * "90,000 - 110,000 USD", "1.5k - 2k", or "$1.2M". Figures are normalized to
 * annual whole units (e.g. 120_000, 1_200_000) in the order they appear.
 */
const SALARY_FIGURE_PATTERN = /(\d[\d,]*(?:\.\d+)?)\s*([kKmMbB])?(?![A-Za-z])/g;

const SUFFIX_MULTIPLIERS: Readonly<Record<string, number>> = {
  k: 1_000,
  m: 1_000_000,
  b: 1_000_000_000,
};

const parseFigure = (raw: string, suffix: string | undefined): number | null => {
  const value = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(value) || value < 0) return null;
  const multiplier = suffix ? SUFFIX_MULTIPLIERS[suffix.toLowerCase()] : undefined;
  // Bare figures below 1_000 are almost always abbreviated annual salaries
  // ("90 - 110" meaning $90k - $110k), preserving the original heuristic.
  const scaled =
    multiplier !== undefined
      ? value * multiplier
      : value < 1000
        ? value * 1000
        : value;
  // A finite source figure can still overflow to Infinity after scaling;
  // reject it instead of letting Infinity pollute bounds and formatting.
  if (!Number.isFinite(scaled)) return null;
  return Math.round(scaled);
};

/** Returns every salary figure in [text], normalized to annual units. */
export const parseSalaryFigures = (text: string | null | undefined): number[] => {
  if (typeof text !== "string" || text.trim() === "") return [];
  const figures: number[] = [];
  for (const match of text.matchAll(SALARY_FIGURE_PATTERN)) {
    const parsed = parseFigure(match[1], match[2]);
    if (parsed !== null && parsed > 0) figures.push(parsed);
  }
  return figures;
};

/** Lowest and highest figures found in a salary range, or null when none. */
export const parseSalaryBounds = (
  text: string | null | undefined,
): { min: number; max: number } | null => {
  const figures = parseSalaryFigures(text);
  if (figures.length === 0) return null;
  return { min: Math.min(...figures), max: Math.max(...figures) };
};

/** Formats a scaled figure, dropping a trailing ".0". */
const formatScaled = (value: number): string =>
  Number.isInteger(value)
    ? String(value)
    : value.toFixed(1).replace(/\.0$/, "");

/** Renders one figure compactly: 120_000 -> "$120k", 1_200_000 -> "$1.2M". */
const formatOneFigure = (value: number): string => {
  if (!Number.isFinite(value) || value <= 0) return "$0";
  if (value >= 1_000_000_000) {
    return `$${formatScaled(value / 1_000_000_000)}B`;
  }
  if (value >= 1_000_000) {
    return `$${formatScaled(value / 1_000_000)}M`;
  }
  if (value < 1000) return `$${Math.round(value)}`;
  return `$${formatScaled(value / 1000)}k`;
};

/**
 * Renders parsed bounds as display copy ("$120k – $150k"). A single figure
 * collapses to itself; null bounds produce an empty string so callers can
 * interpolate without branching.
 */
export const formatSalaryRange = (
  bounds: { min: number; max: number } | null,
): string => {
  if (!bounds) return "";
  const min = formatOneFigure(bounds.min);
  const max = formatOneFigure(bounds.max);
  return min === max ? min : `${min} – ${max}`;
};

/** True when two salary ranges intersect, treating null bounds as absent. */
export const salaryRangesOverlap = (
  a: { min: number; max: number } | null,
  b: { min: number; max: number } | null,
): boolean => {
  if (!a || !b) return false;
  return a.min <= b.max && b.min <= a.max;
};
