import type { Express } from "express";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { env } from "../config/env.js";
import { forbidden } from "../lib/errors.js";

export function applySecurityMiddleware(app: Express): void {
  // Never advertise Express version in response headers
  app.disable("x-powered-by");

  // Trust the first reverse proxy (Render/Vercel/Nginx) in production so req.ip and secure cookies work
  if (env.isProduction) {
    app.set("trust proxy", 1);
  }

  app.use(
    helmet({
      // API serves JSON/SSE, so default-src 'none' prevents browsers from executing accidental HTML
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"]
        }
      },
      crossOriginResourcePolicy: { policy: "same-site" },
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
      hsts: env.isProduction
        ? { maxAge: 31536000, includeSubDomains: true, preload: false }
        : false
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        // Allow server-to-server requests or curl with no Origin header
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalized = origin.replace(/\/$/, "");
        if (env.allowedOrigins.includes(normalized)) {
          callback(null, true);
          return;
        }
        callback(forbidden("Origin is not allowed by CORS policy.", "CORS_DENIED"));
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token", "X-Request-Id"],
      exposedHeaders: ["X-Request-Id"],
      maxAge: 600
    })
  );

  app.use(cookieParser());

  // Small body limit protects against oversized payload memory attacks
  app.use(express.json({ limit: "100kb" }));
  app.use(express.urlencoded({ extended: false, limit: "50kb" }));
}