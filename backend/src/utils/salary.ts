/**
 * Parses salary figures from free-text ranges such as "$120k - $150k",
 * "90,000 - 110,000 USD", or "1.5k - 2k". Figures are normalized to annual
 * whole units (e.g. 120_000) in the order they appear.
 */
const SALARY_FIGURE_PATTERN = /(\d[\d,]*(?:\.\d+)?)\s*([kK])?/g;

const parseFigure = (raw: string, hasK: boolean): number | null => {
  const value = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(value) || value < 0) return null;
  const scaled = hasK ? value * 1000 : value < 1000 ? value * 1000 : value;
  // A finite source figure can still overflow to Infinity after the k/unit
  // scaling; reject it instead of letting Infinity pollute bounds and formatting.
  if (!Number.isFinite(scaled)) return null;
  return Math.round(scaled);
};

/** Returns every salary figure in [text], normalized to annual units. */
export const parseSalaryFigures = (text: string | null | undefined): number[] => {
  if (typeof text !== "string" || text.trim() === "") return [];
  const figures: number[] = [];
  for (const match of text.matchAll(SALARY_FIGURE_PATTERN)) {
    const parsed = parseFigure(match[1], Boolean(match[2]));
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

/** Renders one figure compactly: 120_000 -> "$120k", 950 -> "$950". */
const formatOneFigure = (value: number): string => {
  if (value < 1000) return `$${Math.round(value)}`;
  const thousands = value / 1000;
  const label = Number.isInteger(thousands)
    ? String(thousands)
    : thousands.toFixed(1).replace(/\.0$/, "");
  return `$${label}k`;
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
