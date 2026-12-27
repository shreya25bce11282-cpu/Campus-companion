import type { NextFunction, Request, Response } from "express";
import type { ZodTypeAny } from "zod";
import { badRequest } from "../lib/errors.js";

type RequestPart = "body" | "query" | "params";

export function validate(schema: ZodTypeAny, part: RequestPart = "body") {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req[part]);
    if (!result.success) {
      const issues = result.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message
      }));
      next(
        badRequest(
          issues[0]?.message ?? "Please check the fields you entered.",
          "VALIDATION_ERROR",
          issues
        )
      );
      return;
    }

    // Overwrite with the validated and stripped Zod output so unknown keys never sneak through
    req[part] = result.data;
    next();
  };
}