import type { NextFunction, Request, RequestHandler, Response } from "express";
import { Prisma } from "@prisma/client";
import { AppError, notFound } from "../lib/errors.js";
import { logger } from "../lib/logger.js";
import { env } from "../config/env.js";

// Wraps async Express 4 route handlers so rejected Promises reach errorHandler cleanly
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction): void {
  next(notFound("That endpoint does not exist."));
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = req.requestId;

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        requestId,
        ...(err.details !== undefined ? { details: err.details } : {})
      }
    });
    return;
  }

  // Handle malformed JSON bodies cleanly
  if (
    err instanceof SyntaxError &&
    "status" in err &&
    (err as { status?: number }).status === 400
  ) {
    res.status(400).json({
      error: {
        code: "INVALID_JSON",
        message: "The request body is not valid JSON.",
        requestId
      }
    });
    return;
  }

  // Translate common Prisma errors into friendly HTTP codes without exposing SQL
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      res.status(409).json({
        error: {
          code: "DUPLICATE_ENTRY",
          message: "A record with that unique value already exists.",
          requestId
        }
      });
      return;
    }
    if (err.code === "P2025") {
      res.status(404).json({
        error: {
          code: "NOT_FOUND",
          message: "The requested record was not found.",
          requestId
        }
      });
      return;
    }
  }

  logger.error(
    {
      requestId,
      method: req.method,
      path: req.path,
      errName: err instanceof Error ? err.name : "UnknownError",
      errMessage: err instanceof Error ? err.message : String(err)
    },
    "Unhandled server error"
  );

  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: env.isProduction
        ? "Something unexpected went wrong on our side. Please try again shortly."
        : err instanceof Error
          ? err.message
          : "Unexpected server error.",
      requestId
    }
  });
}