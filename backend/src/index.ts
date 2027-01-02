import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import fs from "fs";
import morgan from "morgan";
import { routes } from "./routes";
import { errorHandler } from "./middleware/errorHandler";
import { config } from "./config";
import { logger } from "./utils/logger";
import { apiLimiter } from "./middleware/rateLimiter";
import { ApiError } from "./utils/ApiError";
import prisma, { checkDatabaseConnection } from "./config/prisma";

// Load environment variables from the .env file
dotenv.config();

// Ensure the file upload directory exists before accepting any uploads.
// A failure here means no upload can ever succeed, so fail fast with a clear
// message instead of crashing later with a raw filesystem stack trace.
try {
  fs.mkdirSync(config.uploadDir, { recursive: true });
} catch (error) {
  logger.error(
    `Failed to create upload directory "${config.uploadDir}": ${
      error instanceof Error ? error.message : error
    }`,
  );
  process.exit(1);
}

// Initialize the Express application instance
const app = express();

// Do not advertise the framework version in responses.
app.disable("x-powered-by");

// Honour proxy headers (ALB/Heroku) so rate limiting and logs see real IPs.
// `TRUST_PROXY` can tune this (or disable it) when deployment topology differs.
app.set("trust proxy", config.trustProxy);

// Minimal hardening headers that require no extra dependency.
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "geolocation=(), camera=(), microphone=()");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Authorization");
  next();
});

// Enable Cross-Origin Resource Sharing (CORS) with configurable origins.
// `CORS_ORIGIN` may hold a comma-separated allow-list; a bare "*" keeps the
// permissive default for local development.
const allowedOrigins = config.corsOrigins;
const allowsAnyOrigin = allowedOrigins.includes("*");
if (config.isProduction && allowsAnyOrigin) {
  logger.warn(
    "[cors] CORS_ORIGIN is '*' in production; set an explicit allow-list to avoid exposing the API to any website.",
  );
}
app.use(cors({
  origin: allowsAnyOrigin
    ? true
    : (origin, callback) => {
        // Same-origin/curl requests have no Origin header and are allowed.
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        // Surface a deliberate 403 through the error handler instead of an
        // unhandled Error that would be logged and reported as a 500.
        callback(ApiError.forbidden("Origin is not allowed by CORS"));
      },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
}));

// Parse incoming JSON payloads with size limits
app.use(express.json({ limit: `${config.jsonBodyLimitMb}mb` }));
app.use(express.urlencoded({ extended: true, limit: `${config.jsonBodyLimitMb}mb` }));

// Liveness probe for containers and load balancers; kept outside the API
// prefix so it works even when routes fail to mount.
app.get("/health", (_req, res) => {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.status(200).json({
    success: true,
    message: "OK",
    data: {
      uptime: process.uptime(),
      environment: config.nodeEnv,
      rateLimitingEnabled: config.enableRateLimiting,
    },
  });
});

// Readiness probe: reports whether dependencies (the database) are reachable
// so orchestrators do not route traffic to an instance that cannot serve it.
app.get("/ready", async (_req, res) => {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  const databaseReady = await checkDatabaseConnection();
  res.status(databaseReady ? 200 : 503).json({
    success: databaseReady,
    message: databaseReady ? "Ready" : "Database unavailable",
    data: { database: databaseReady ? "up" : "down" },
  });
});

// Strip the query string before logging: URLs may contain tokens or search
// terms that should never be persisted in access logs.
morgan.token("safe-url", (req) => (req.url ?? "").split("?")[0]);
const morganStream = { write: (message: string) => logger.http(message.trim()) };
app.use(morgan(":method :safe-url :status :response-time ms - :res[content-length]", { stream: morganStream }));

if (config.enableRateLimiting) {
  logger.info("Rate limiting is enabled");
  app.use(config.apiPrefix, apiLimiter);
}

app.use(config.apiPrefix, routes);

app.use(errorHandler);

const HOST = "0.0.0.0";
const SHUTDOWN_TIMEOUT_MS = 10_000;

const server = app.listen(config.port, HOST, () => {
  logger.info(
    `Server listening on http://${HOST}:${config.port} (prefix: ${config.apiPrefix}, ` +
    `env: ${config.nodeEnv}, uploads: ${config.uploadDir})`,
  );
});

// Keep idle connections shorter than typical proxy timeouts (ALB/Heroku ~60s)
// to avoid the socket being reaped mid-response and surfacing as a 502.
server.keepAliveTimeout = 30_000;
server.headersTimeout = 35_000;

// Distinguish bind failures (e.g. port already in use) from request errors.
server.on("error", (error: NodeJS.ErrnoException) => {
  logger.error(`Server error: ${error.code ?? ""} ${error.message}`);
  process.exit(1);
});

/**
 * Stops accepting new connections, waits for in-flight requests to drain
 * (bounded by SHUTDOWN_TIMEOUT_MS), then closes the Prisma connection pool.
 * Idempotent so double signals (SIGTERM then SIGINT) are safe.
 */
let shuttingDown = false;
const shutdown = (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`${signal} received; shutting down gracefully`);

  const forceExitTimer = setTimeout(() => {
    logger.warn(`Graceful shutdown timed out after ${SHUTDOWN_TIMEOUT_MS}ms; forcing exit`);
    process.exit(0);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExitTimer.unref();

  server.close(async () => {
    try {
      await prisma.$disconnect();
    } catch (error) {
      logger.warn(`Prisma disconnect failed: ${error instanceof Error ? error.message : error}`);
    }
    process.exit(0);
  });
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

process.on("unhandledRejection", (reason) => {
  logger.error(`Unhandled promise rejection: ${reason instanceof Error ? reason.stack ?? reason.message : reason}`);
});

process.on("uncaughtException", (error) => {
  logger.error(`Uncaught exception: ${error.stack ?? error.message}`);
  process.exit(1);
});
