import { Request, Response, NextFunction } from "express";
import { ZodSchema } from "zod";

/**
 * Generic validation middleware using Zod schemas.
 * Intercepts requests, parses the body/query/params against a given schema,
 * and returns formatted errors if validation fails.
 */
export const validate = (schema: ZodSchema) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse({
      body: req.body,
      params: req.params,
      query: req.query,
    });

    if (!parsed.success) {
      // Cap the number of reported issues so pathological payloads cannot
      // produce megabytes of JSON in the response.
      const MAX_REPORTED_ERRORS = 25;
      const issues = parsed.error.issues;
      // Zod can report the same field twice (e.g. two refinements); collapse
      // duplicates so clients can render one message per field. Cap the work
      // before deduplicating as pathological payloads can yield thousands of
      // issues.
      const seen = new Set<string>();
      const errors = issues
        .slice(0, MAX_REPORTED_ERRORS * 4)
        .filter((issue) => {
          const key = `${issue.path.join(".")}|${issue.message}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .slice(0, MAX_REPORTED_ERRORS)
        .map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
          code: issue.code,
        }));

      const first = issues[0];
      const summary = first
        ? `${first.path.join(".") || "request"}: ${first.message}`
        : "Invalid request payload";

      res.status(400).json({
        success: false,
        message: `Validation failed — ${summary}`,
        errors,
        meta: issues.length > MAX_REPORTED_ERRORS
          ? { truncated: true, totalIssues: issues.length }
          : null,
        data: null,
      });
      return;
    }

    // Write the coerced/transformed values back onto the request so
    // downstream handlers see normalized data (defaults applied, email
    // lowercased, strings trimmed, etc.).
    const { body, params, query } = parsed.data as {
      body?: unknown;
      params?: unknown;
      query?: unknown;
    };
    if (body !== undefined) req.body = body;
    if (params !== undefined) req.params = params as Request["params"];
    if (query !== undefined) req.query = query as Request["query"];
    next();
  };
};
