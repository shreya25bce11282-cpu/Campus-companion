import pino from "pino";
import { env } from "../config/env.js";

// Redaction acts like a black marker before any log line leaves the server.
// Even if an object containing sensitive fields is passed by mistake, Pino masks it.
const redactPaths = [
  "req.headers.authorization",
  "req.headers.cookie",
  "req.headers['x-csrf-token']",
  "res.headers['set-cookie']",
  "password",
  "newPassword",
  "passwordHash",
  "token",
  "accessToken",
  "refreshToken",
  "totpCode",
  "totpSecret",
  "wrappedDataKey",
  "note",
  "content",
  "message",
  "reflection",
  "counselorNote",
  "studentNote",
  "trustedContactPhone",
  "trustedContactEmail",
  "*.password",
  "*.token",
  "*.accessToken",
  "*.refreshToken",
  "*.content",
  "*.note",
  "*.message"
];

export const logger = pino({
  level: env.isTest ? "silent" : env.LOG_LEVEL,
  redact: {
    paths: redactPaths,
    censor: "[REDACTED]"
  },
  ...(env.NODE_ENV === "development"
    ? {
        transport: {
          target: "pino-pretty",
          options: {
            colorize: true,
            translateTime: "SYS:HH:MM:ss",
            ignore: "pid,hostname"
          }
        }
      }
    : {})
});