import { Request, Response, NextFunction } from "express";
import { ZodEffects, ZodError, ZodIntersection, ZodIssue, ZodObject, ZodSchema } from "zod";
import { applyNoStore } from "../utils/cache";
import { errorEnvelope } from "../utils/envelope";

export type RequestSection = "body" | "params" | "query";

export interface ValidationFieldError {
  field: string;
  message: string;
  code: string;
  location?: RequestSection;
}

export type ValidateMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction,
) => void;

const REQUEST_SECTIONS: readonly RequestSection[] = ["body", "params", "query"];
const MAX_REPORTED_ERRORS = 25;

const isRequestSection = (value: string): value is RequestSection =>
  value === "body" || value === "params" || value === "query";

const flattenIssues = (issues: readonly ZodIssue[]): ZodIssue[] => {
  const flattened: ZodIssue[] = [];
  for (const issue of issues) {
    if (issue.code === "invalid_union") {
      for (const nested of issue.unionErrors) {
        flattened.push(...flattenIssues(nested.issues));
      }
    } else {
      flattened.push(issue);
    }
  }
  return flattened;
};

const formatPath = (
  path: readonly (string | number)[],
): { field: string; location?: RequestSection } => {
  const parts = path.map(String);
  const first = parts[0];
  if (first !== undefined && isRequestSection(first)) {
    const field = parts.slice(1).join(".");
    return { field: field || "request", location: first };
  }
  return { field: parts.join(".") || "request" };
};

export const formatZodIssues = (
  error: ZodError,
  max = MAX_REPORTED_ERRORS,
): { errors: ValidationFieldError[]; totalIssues: number } => {
  const flattened = flattenIssues(error.issues);
  // A NaN or negative cap would either disable the cap entirely (every
  // comparison with NaN is false) or report no errors at all; fall back to the
  // default budget instead.
  const cap = Number.isFinite(max) && max >= 0 ? Math.floor(max) : MAX_REPORTED_ERRORS;
  const seen = new Set<string>();
  const errors: ValidationFieldError[] = [];

  for (const issue of flattened) {
    if (errors.length >= cap) break;
    const { field, location } = formatPath(issue.path);
    const key = `${location ?? ""}|${field}|${issue.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    errors.push({
      field,
      message: issue.message,
      code: issue.code,
      ...(location ? { location } : {}),
    });
  }

  return { errors, totalIssues: flattened.length };
};

const unwrapEffects = (schema: ZodSchema): ZodSchema => {
  let current: ZodSchema = schema;
  while (current instanceof ZodEffects) {
    current = current._def.schema;
  }
  return current;
};

const declaredSections = (schema: ZodSchema): readonly RequestSection[] => {
  const unwrapped = unwrapEffects(schema);
  if (unwrapped instanceof ZodObject) {
    const shape = unwrapped.shape as Record<string, unknown>;
    return REQUEST_SECTIONS.filter((section) => section in shape);
  }
  // `A.and(B)` intersects two object schemas; parse every section declared by
  // either side so a composed schema keeps the same partial-request behavior.
  if (unwrapped instanceof ZodIntersection) {
    const left = new Set(declaredSections(unwrapped._def.left));
    const right = new Set(declaredSections(unwrapped._def.right));
    return REQUEST_SECTIONS.filter(
      (section) => left.has(section) || right.has(section)
    );
  }
  return REQUEST_SECTIONS;
};

const readSection = (req: Request, section: RequestSection): unknown => {
  if (section === "body") return req.body;
  if (section === "params") return req.params;
  return req.query;
};

const writeSection = (
  req: Request,
  section: RequestSection,
  value: unknown,
): void => {
  if (value === undefined) return;
  if (section === "body") {
    req.body = value;
    return;
  }
  if (section === "params") {
    req.params = value as Request["params"];
    return;
  }
  req.query = value as Request["query"];
};

/**
 * Generic validation middleware using Zod schemas.
 * Parses only the request sections the schema declares, writes the sanitized
 * values back without touching the original payload objects, and reports
 * flattened field paths for both simple and union validation failures.
 */
export const validate = (schema: ZodSchema): ValidateMiddleware => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const sections = declaredSections(schema);
    const payload: Partial<Record<RequestSection, unknown>> = {};
    for (const section of sections) {
      payload[section] = readSection(req, section);
    }

    const parsed = schema.safeParse(payload);

    if (!parsed.success) {
      const { errors, totalIssues } = formatZodIssues(parsed.error);
      const first = errors[0];
      const summary = first
        ? `${first.location ? `${first.location}.` : ""}${first.field}: ${first.message}`
        : "Invalid request payload";

      // Validation failures echo request field names back to the caller and
      // must never be cached by an intermediary.
      applyNoStore(res);
      res.status(400).json(
        errorEnvelope(
          `Validation failed — ${summary}`,
          errors,
          totalIssues > errors.length ? { truncated: true, totalIssues } : null,
        ),
      );
      return;
    }

    if (
      parsed.data !== null &&
      typeof parsed.data === "object" &&
      !Array.isArray(parsed.data)
    ) {
      const data = parsed.data as Record<string, unknown>;
      for (const section of sections) {
        writeSection(req, section, data[section]);
      }
    }

    next();
  };
};
