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
      const errors = parsed.error.errors.map((e) => ({
        field: e.path.join("."),
        message: e.message,
        code: e.code,
      }));

      const first = parsed.error.errors[0];
      const summary = first
        ? `${first.path.join(".") || "request"}: ${first.message}`
        : "Invalid request payload";

      res.status(400).json({
        success: false,
        message: `Validation failed — ${summary}`,
        errors,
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
