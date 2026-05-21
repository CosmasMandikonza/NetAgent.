import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import dotenv from "dotenv";
import { requirePayment } from "./x402";
import { verifyClaims } from "./verifier";
import { logProbeToContract } from "./chainLog";

// ─── Load Environment ───────────────────────────────────────────────────────

dotenv.config();

// ─── Startup Validation ─────────────────────────────────────────────────────

const REQUIRED_ENV_VARS = [
  "FACT_CHECK_WALLET",
  "FACT_CHECK_PRIVATE_KEY",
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

const PORT = parseInt(process.env.PORT || "3002", 10);
const VERSION = "1.0.0";
const KXUSD_ADDRESS = "0x1b7425d288ea676FCBc65c29711fccF0B6D5c293";
const DEFAULT_PRICE = BigInt(
  process.env.FACT_CHECK_PRICE || "5000000000000000"
); // 0.005 KXUSD

// ─── Express App ────────────────────────────────────────────────────────────

const app = express();

// ─── Global Middleware ──────────────────────────────────────────────────────

app.use(helmet());
app.use(cors({ origin: "*" }));
app.use(express.json({ limit: "1mb" }));

// Rate limiting: 100 requests per 15 minutes per IP
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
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
    merchantWallet: process.env.FACT_CHECK_WALLET,
  });
});

// ─── Health Check Endpoint ─────────────────────────────────────────────────

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "fact-check",
    version: VERSION,
    wallet: process.env.FACT_CHECK_WALLET,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// ─── Main Verify Endpoint ──────────────────────────────────────────────────

app.post(
  "/api/verify",
  requirePayment(DEFAULT_PRICE),
  async (req: express.Request, res: express.Response) => {
    const startTime = performance.now();

    try {
      // 1. Validate request body
      const { claims, context } = req.body as {
        claims?: string[];
        context?: string;
      };

      // Claims must be an array
      if (!Array.isArray(claims)) {
        res.status(400).json({
          error: "Request body must contain a 'claims' array",
          timestamp: new Date().toISOString(),
          service: "fact-check",
        });
        return;
      }

      // At least 1 claim required
      if (claims.length === 0) {
        res.status(400).json({
          error: "At least one claim required",
          timestamp: new Date().toISOString(),
          service: "fact-check",
        });
        return;
      }

      // Max 5 claims per request
      if (claims.length > 5) {
        res.status(400).json({
          error: "Maximum 5 claims per request",
          timestamp: new Date().toISOString(),
          service: "fact-check",
        });
        return;
      }

      // Validate each claim: must be string, max 300 chars
      for (let i = 0; i < claims.length; i++) {
        if (typeof claims[i] !== "string" || claims[i].trim().length === 0) {
          res.status(400).json({
            error: `Claim at index ${i} must be a non-empty string`,
            timestamp: new Date().toISOString(),
            service: "fact-check",
          });
          return;
        }
        if (claims[i].length > 300) {
          res.status(400).json({
            error: `Claim at index ${i} exceeds 300 character limit (${claims[i].length} chars)`,
            maxLength: 300,
            claimIndex: i,
            timestamp: new Date().toISOString(),
            service: "fact-check",
          });
          return;
        }
      }

      // 2. Verify claims (payment already verified by middleware)
      const result = await verifyClaims(claims, context);

      const totalLatencyMs = Math.round(performance.now() - startTime);

      // 3. Compute quality basis points for chain logging
      // Higher overallReliability → higher quality
      let qualityBps = 0;
      if (result.claims.length > 0) {
        // Quality based on average confidence across all claims
        const avgConfidence =
          result.claims.reduce((sum, c) => sum + c.confidence, 0) /
          result.claims.length;
        // Scale to basis points, with latency penalty
        const latencyPenalty =
          totalLatencyMs < 300 ? 0 : totalLatencyMs < 1000 ? 500 : totalLatencyMs < 3000 ? 1500 : 3000;
        qualityBps = Math.max(0, Math.round(avgConfidence * 10000 - latencyPenalty));
      }

      const txRef = (req as any).paymentTxRef || "no-tx";

      // 4. Log probe data to reputation contract (fire-and-forget)
      const serviceWallet = process.env.FACT_CHECK_WALLET!;
      logProbeToContract(
        serviceWallet,
        result.claims.some((c) => c.verdict !== "UNVERIFIABLE"),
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
          service: "fact-check",
          from: (req as any).paymentFrom,
          value: DEFAULT_PRICE.toString(),
          asset: KXUSD_ADDRESS,
          timestamp: Date.now(),
          txRef,
        })
      ).toString("base64");

      // 6. Return 200 with result and custom headers
      res.setHeader("X-PAYMENT-RESPONSE", receipt);
      res.setHeader("X-SERVICE", "NetAgent/FactCheck");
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
          service: "fact-check",
        });
        return;
      }

      // Generic error handler
      console.error("Unexpected error in /api/verify:", err);
      res.status(500).json({
        error: err instanceof Error ? err.message : "Internal server error",
        timestamp: new Date().toISOString(),
        service: "fact-check",
      });
    }
  }
);

// ─── 404 Catch-All ─────────────────────────────────────────────────────────

app.use((_req, res) => {
  res.status(404).json({
    error: "Not found. Available endpoints: GET /health, POST /api/verify, GET /.well-known/kite-payment.json",
    timestamp: new Date().toISOString(),
    service: "fact-check",
  });
});

// ─── Start Server ───────────────────────────────────────────────────────────

const server = app.listen(PORT, () => {
  console.log(`[NetAgent FactCheck] Service started on port ${PORT}`);
  console.log(`  Health check:          http://localhost:${PORT}/health`);
  console.log(`  Verify endpoint:       POST http://localhost:${PORT}/api/verify`);
  console.log(`  Payment discovery:     http://localhost:${PORT}/.well-known/kite-payment.json`);
  console.log(`  Price per call:        ${DEFAULT_PRICE.toString()} wei KXUSD`);
  console.log(`  Service wallet:        ${process.env.FACT_CHECK_WALLET}`);
  console.log(`  Kite RPC:              ${process.env.KITE_RPC_URL}`);
  console.log(`  Reputation contract:   ${process.env.REPUTATION_CONTRACT_ADDRESS || "(not set)"}`);
  console.log(`  Anthropic API:         ${process.env.ANTHROPIC_API_KEY ? "configured" : "(not set — heuristic only)"}`);
});

// ─── Graceful Shutdown ─────────────────────────────────────────────────────

function gracefulShutdown(signal: string): void {
  console.log(`\n[NetAgent FactCheck] Received ${signal}, shutting down gracefully...`);
  server.close(() => {
    console.log("[NetAgent FactCheck] HTTP server closed.");
    process.exit(0);
  });

  // Force close after 10 seconds
  setTimeout(() => {
    console.error("[NetAgent FactCheck] Forced shutdown after timeout.");
    process.exit(1);
  }, 10000);
}

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));
