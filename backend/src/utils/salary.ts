/**
 * Parses salary figures from free-text ranges such as "$120k - $150k",
 * "90,000 - 110,000 USD", or "1.5k - 2k". Figures are normalized to annual
 * whole units (e.g. 120_000) in the order they appear.
 */
const SALARY_FIGURE_PATTERN = /(\d[\d,]*(?:\.\d+)?)\s*([kK])?/g;

const parseFigure = (raw: string, hasK: boolean): number | null => {
  const value = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(value) || value < 0) return null;
  if (hasK) return Math.round(value * 1000);
  return value < 1000 ? Math.round(value * 1000) : Math.round(value);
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
