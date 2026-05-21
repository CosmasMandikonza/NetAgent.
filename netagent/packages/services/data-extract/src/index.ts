import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import dotenv from "dotenv";
import { requirePayment } from "./x402";
import { extractData } from "./extractor";
import { logProbeToContract } from "./chainLog";

// ─── Load Environment ───────────────────────────────────────────────────────

dotenv.config();

// ─── Startup Validation ─────────────────────────────────────────────────────

const REQUIRED_ENV_VARS = [
  "DATA_EXTRACT_WALLET",
  "DATA_EXTRACT_PRIVATE_KEY",
  "KITE_RPC_URL",
];

const missingEnvVars = REQUIRED_ENV_VARS.filter((v) => !process.env[v]);

if (missingEnvVars.length > 0) {
  console.error(
    `FATAL: Missing required environment variables: ${missingEnvVars.join(", ")}`
  );
  console.error(
    "Set these variables before starting the service. See .env.example for details."
  );
  process.exit(1);
}

// ─── Constants ──────────────────────────────────────────────────────────────

const PORT = parseInt(process.env.PORT || "3001", 10);
const VERSION = "1.0.0";
const KXUSD_ADDRESS = "0x1b7425d288ea676FCBc65c29711fccF0B6D5c293";
const DEFAULT_PRICE = BigInt(
  process.env.DATA_EXTRACT_PRICE || "10000000000000000"
); // 0.01 KXUSD

// ─── Express App ────────────────────────────────────────────────────────────

const app = express();

// ─── Global Middleware ──────────────────────────────────────────────────────

app.use(helmet());
app.use(cors({ origin: "*" }));
app.use(express.json({ limit: "1mb" }));

// Rate limiting: 100 requests per 15 minutes per IP
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Too many requests from this IP, please try again later.",
    retryAfter: "15 minutes",
  },
  keyGenerator: (req) => {
    return req.ip || req.socket.remoteAddress || "unknown";
  },
});
app.use(limiter);

// ─── Kite Payment Discovery Endpoint ───────────────────────────────────────

app.get("/.well-known/kite-payment.json", (_req, res) => {
  res.json({
    network: "kite-testnet",
    paymentScheme: "gokite-aa",
    asset: KXUSD_ADDRESS,
    merchantWallet: process.env.DATA_EXTRACT_WALLET,
  });
});

// ─── Health Check Endpoint ─────────────────────────────────────────────────

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "data-extract",
    version: VERSION,
    wallet: process.env.DATA_EXTRACT_WALLET,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// ─── Main Extract Endpoint ─────────────────────────────────────────────────

app.get(
  "/api/extract",
  requirePayment(DEFAULT_PRICE),
  async (req: express.Request, res: express.Response) => {
    const startTime = performance.now();

    try {
      // 1. Validate query parameter
      const q = req.query.q as string | undefined;

      if (!q || typeof q !== "string" || q.trim().length === 0) {
        res.status(400).json({
          error: "Query parameter 'q' is required and must be a non-empty string",
          timestamp: new Date().toISOString(),
          service: "data-extract",
        });
        return;
      }

      if (q.length > 500) {
        res.status(400).json({
          error: "Query parameter 'q' must not exceed 500 characters",
          maxLength: 500,
          actualLength: q.length,
          timestamp: new Date().toISOString(),
          service: "data-extract",
        });
        return;
      }

      // Parse maxResults (default 5, max 20)
      const maxResultsParam = req.query.maxResults as string | undefined;
      let maxResults = 5;
      if (maxResultsParam) {
        const parsed = parseInt(maxResultsParam, 10);
        if (!isNaN(parsed) && parsed > 0) {
          maxResults = Math.min(parsed, 20);
        }
      }

      // 2. Extract data (payment already verified by middleware)
      const result = await extractData(q, { maxResults });

      const totalLatencyMs = Math.round(performance.now() - startTime);

      // 3. Compute quality basis points based on result count and latency
      let qualityBps = 0;
      if (result.results.length > 0) {
        // Quality: 10000 (best) if full results returned quickly,
        // degrades with fewer results and slower responses
        const resultRatio = Math.min(result.results.length / maxResults, 1.0);
        const latencyPenalty =
          totalLatencyMs < 300 ? 0 : totalLatencyMs < 1000 ? 500 : totalLatencyMs < 3000 ? 1500 : 3000;
        qualityBps = Math.max(0, Math.round(resultRatio * 10000 - latencyPenalty));
      }

      const txRef = (req as any).paymentTxRef || "no-tx";

      // 4. Log probe data to reputation contract (fire-and-forget)
      const serviceWallet = process.env.DATA_EXTRACT_WALLET!;
      logProbeToContract(
        serviceWallet,
        result.results.length > 0,
        totalLatencyMs,
        qualityBps,
        txRef
      ).catch(() => {
        // Intentionally swallowed — chainLog already handles errors internally
      });

      // 5. Build payment receipt header
      const receipt = Buffer.from(
        JSON.stringify({
          status: "verified",
          service: "data-extract",
          from: (req as any).paymentFrom,
          value: DEFAULT_PRICE.toString(),
          asset: KXUSD_ADDRESS,
          timestamp: Date.now(),
          txRef,
        })
      ).toString("base64");

      // 6. Return 200 with result and custom headers
      res.setHeader("X-PAYMENT-RESPONSE", receipt);
      res.setHeader("X-SERVICE", "NetAgent/DataExtract");
      res.setHeader("X-TX-REF", txRef);

      res.json(result);
    } catch (err: any) {
      // Handle DuckDuckGo rate limit (429) → 503 with Retry-After
      if (err?.statusCode === 429) {
        res.setHeader("Retry-After", "60");
        res.status(503).json({
          error: "Upstream search service rate limit exceeded. Please retry later.",
          retryAfterSeconds: 60,
          timestamp: new Date().toISOString(),
          service: "data-extract",
        });
        return;
      }

      // Generic error handler
      console.error("Unexpected error in /api/extract:", err);
      res.status(500).json({
        error: err instanceof Error ? err.message : "Internal server error",
        timestamp: new Date().toISOString(),
        service: "data-extract",
      });
    }
  }
);

// ─── 404 Catch-All ─────────────────────────────────────────────────────────

app.use((_req, res) => {
  res.status(404).json({
    error: "Not found. Available endpoints: GET /health, GET /api/extract?q=<query>, GET /.well-known/kite-payment.json",
    timestamp: new Date().toISOString(),
    service: "data-extract",
  });
});

// ─── Start Server ───────────────────────────────────────────────────────────

const server = app.listen(PORT, () => {
  console.log(`[NetAgent DataExtract] Service started on port ${PORT}`);
  console.log(`  Health check:          http://localhost:${PORT}/health`);
  console.log(`  Extract endpoint:      GET http://localhost:${PORT}/api/extract?q=<query>`);
  console.log(`  Payment discovery:     http://localhost:${PORT}/.well-known/kite-payment.json`);
  console.log(`  Price per call:        ${DEFAULT_PRICE.toString()} wei KXUSD`);
  console.log(`  Service wallet:        ${process.env.DATA_EXTRACT_WALLET}`);
  console.log(`  Kite RPC:              ${process.env.KITE_RPC_URL}`);
  console.log(`  Reputation contract:   ${process.env.REPUTATION_CONTRACT_ADDRESS || "(not set)"}`);
});

// ─── Graceful Shutdown ─────────────────────────────────────────────────────

function gracefulShutdown(signal: string): void {
  console.log(`\n[NetAgent DataExtract] Received ${signal}, shutting down gracefully...`);
  server.close(() => {
    console.log("[NetAgent DataExtract] HTTP server closed.");
    process.exit(0);
  });

  // Force close after 10 seconds
  setTimeout(() => {
    console.error("[NetAgent DataExtract] Forced shutdown after timeout.");
    process.exit(1);
  }, 10000);
}

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));
