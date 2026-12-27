export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly isOperational: boolean;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: unknown,
    isOperational = true
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = isOperational;
    Error.captureStackTrace(this, this.constructor);
  }
}

export const badRequest = (message: string, code = "BAD_REQUEST", details?: unknown) =>
  new AppError(400, code, message, details);

export const unauthorized = (message = "Please sign in to continue.", code = "UNAUTHORIZED") =>
  new AppError(401, code, message);

export const forbidden = (
  message = "You do not have permission to perform this action.",
  code = "FORBIDDEN"
) => new AppError(403, code, message);

export const notFound = (message = "The requested resource was not found.", code = "NOT_FOUND") =>
  new AppError(404, code, message);

export const conflict = (message: string, code = "CONFLICT") =>
  new AppError(409, code, message);

export const locked = (message: string, code = "ACCOUNT_LOCKED") =>
  new AppError(423, code, message);

export const tooManyRequests = (
  message = "Too many requests right now. Take a breath and try again shortly.",
  code = "RATE_LIMITED"
) => new AppError(429, code, message);