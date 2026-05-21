import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import dotenv from "dotenv";
import { ContractReader } from "./contractReader";
import { recommendServices, RecommendationResult } from "./recommender";
import { requirePayment } from "./x402";

// ─── Load Environment ───────────────────────────────────────────────────────

dotenv.config();

// ─── Startup Validation ─────────────────────────────────────────────────────

const REQUIRED_ENV_VARS = [
  "REPUTATION_CONTRACT_ADDRESS",
  "KITE_RPC_URL",
  "REGISTRY_WALLET",
];

const missingEnvVars = REQUIRED_ENV_VARS.filter((v) => !process.env[v]);

if (missingEnvVars.length > 0) {
  console.error(
    `FATAL: Missing required environment variables: ${missingEnvVars.join(", ")}`
  );
  process.exit(1);
}

// ─── Constants ──────────────────────────────────────────────────────────────

const PORT = parseInt(process.env.PORT || "3003", 10);
const VERSION = "1.0.0";
const KXUSD_ADDRESS = "0x1b7425d288ea676FCBc65c29711fccF0B6D5c293";
const RECOMMEND_PRICE = BigInt(
  process.env.REGISTRY_RECOMMEND_PRICE || "1000000000000000"
); // 0.001 KXUSD
const REPORT_PRICE = BigInt(
  process.env.REGISTRY_REPORT_PRICE || "2000000000000000"
); // 0.002 KXUSD

// ─── Initialize Contract Reader ─────────────────────────────────────────────

let reader: ContractReader;

try {
  reader = new ContractReader(
    process.env.KITE_RPC_URL!,
    process.env.REPUTATION_CONTRACT_ADDRESS!
  );
} catch (err) {
  console.error("Failed to initialize ContractReader:", err);
  process.exit(1);
}

// ─── Express App ────────────────────────────────────────────────────────────

const app = express();

// ─── Global Middleware ──────────────────────────────────────────────────────

app.use(helmet());
app.use(cors({ origin: "*" }));
app.use(express.json({ limit: "1mb" }));

// Rate limiting: 300 requests per 15 minutes per IP (higher for registry)
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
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

// ─── Kite Payment Discovery ────────────────────────────────────────────────

app.get("/.well-known/kite-payment.json", (_req, res) => {
  res.json({
    network: "kite-testnet",
    paymentScheme: "gokite-aa",
    asset: KXUSD_ADDRESS,
    merchantWallet: process.env.REGISTRY_WALLET,
  });
});

// ─── Health Check ───────────────────────────────────────────────────────────

app.get("/health", async (_req, res) => {
  const health = await reader.checkHealth();
  res.json({
    status: health.rpcOk ? "ok" : "degraded",
    service: "registry-api",
    version: VERSION,
    wallet: process.env.REGISTRY_WALLET,
    uptime: process.uptime(),
    rpc: health.rpcOk ? "connected" : "unreachable",
    blockNumber: health.blockNumber,
    contract: process.env.REPUTATION_CONTRACT_ADDRESS,
    timestamp: new Date().toISOString(),
  });
});

// ─── GET /api/services (FREE) ───────────────────────────────────────────────

app.get("/api/services", async (_req, res) => {
  try {
    const services = await reader.getAllServiceScores();
    const healthyCount = services.filter((s) => s.isHealthy).length;

    res.setHeader("Cache-Control", "public, max-age=30");
    res.json({
      services,
      lastUpdated: new Date().toISOString(),
      totalServices: services.length,
      healthyServices: healthyCount,
    });
  } catch (err) {
    console.error("Error fetching services:", err);
    res.status(503).json({
      error: "Chain read failed",
      retryAfter: 30,
      timestamp: new Date().toISOString(),
      service: "registry-api",
    });
  }
});

// ─── GET /api/services/:address (FREE) ─────────────────────────────────────

app.get("/api/services/:address", async (req, res) => {
  try {
    const { address } = req.params;
    const service = await reader.getServiceScore(address);

    if (!service) {
      res.status(404).json({
        error: "Service not found or not registered",
        address,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    // Also fetch probe history (last 20)
    const history = await reader.getServiceHistory(address, 20);

    res.json({
      service,
      history,
      lastUpdated: new Date().toISOString(),
    });
  } catch (err) {
    console.error(`Error fetching service ${req.params.address}:`, err);
    res.status(503).json({
      error: "Chain read failed",
      retryAfter: 30,
      timestamp: new Date().toISOString(),
    });
  }
});

// ─── POST /api/recommend (PAID) ────────────────────────────────────────────

app.post(
  "/api/recommend",
  requirePayment(RECOMMEND_PRICE),
  async (req: express.Request, res: express.Response) => {
    try {
      const { task, budget } = req.body as {
        task?: string;
        budget?: string;
      };

      // Validate task
      if (!task || typeof task !== "string" || task.trim().length === 0) {
        res.status(400).json({
          error: "Task description required",
          timestamp: new Date().toISOString(),
          service: "registry-api",
        });
        return;
      }

      if (task.length > 200) {
        res.status(400).json({
          error: "Task description must not exceed 200 characters",
          maxLength: 200,
          actualLength: task.length,
          timestamp: new Date().toISOString(),
        });
        return;
      }

      // Validate budget
      let budgetBigInt: bigint;
      try {
        budgetBigInt = BigInt(budget || "0");
      } catch {
        res.status(400).json({
          error: "Budget must be a valid integer string (wei)",
          timestamp: new Date().toISOString(),
        });
        return;
      }

      // Get all scores and recommend
      const scores = await reader.getAllServiceScores();
      const result: RecommendationResult = recommendServices(
        scores,
        budgetBigInt,
        task
      );

      // Build response with provenance
      const txRef = (req as any).paymentTxRef || "no-tx";
      const receipt = Buffer.from(
        JSON.stringify({
          status: "verified",
          service: "registry-api",
          value: RECOMMEND_PRICE.toString(),
          asset: KXUSD_ADDRESS,
          timestamp: Date.now(),
          txRef,
        })
      ).toString("base64");

      res.setHeader("X-PAYMENT-RESPONSE", receipt);
      res.setHeader("X-SERVICE", "NetAgent/Registry");
      res.setHeader("X-TX-REF", txRef);

      res.json({
        ...result,
        generatedAt: new Date().toISOString(),
        provenanceNote: `All scores derived from on-chain attestations at contract ${process.env.REPUTATION_CONTRACT_ADDRESS}`,
      });
    } catch (err) {
      console.error("Error in /api/recommend:", err);
      res.status(503).json({
        error: "Chain read failed",
        retryAfter: 30,
        timestamp: new Date().toISOString(),
      });
    }
  }
);

// ─── GET /api/report/:address (PAID) ───────────────────────────────────────

app.get(
  "/api/report/:address",
  requirePayment(REPORT_PRICE),
  async (req: express.Request, res: express.Response) => {
    try {
      const address = req.params.address as string;
      const service = await reader.getServiceScore(address);

      if (!service) {
        res.status(404).json({
          error: "Service not found or not registered",
          address,
          timestamp: new Date().toISOString(),
        });
        return;
      }

      // Get last 50 probe records
      const history = await reader.getServiceHistory(address, 50);

      // Compute score trend from last 10 probes
      const recentProbes = history.slice(-10);
      const scoreTrend = recentProbes.map((p) => ({
        timestamp: p.timestamp,
        compositeScore: p.qualityBps, // qualityBps is the per-probe quality
        latency: p.latencyMs,
        success: p.success,
      }));

      const txRef = (req as any).paymentTxRef || "no-tx";
      const receipt = Buffer.from(
        JSON.stringify({
          status: "verified",
          service: "registry-api",
          value: REPORT_PRICE.toString(),
          asset: KXUSD_ADDRESS,
          timestamp: Date.now(),
          txRef,
        })
      ).toString("base64");

      res.setHeader("X-PAYMENT-RESPONSE", receipt);
      res.setHeader("X-SERVICE", "NetAgent/Registry");
      res.setHeader("X-TX-REF", txRef);

      res.json({
        service,
        history,
        scoreTrend,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      console.error(`Error in /api/report/${req.params.address}:`, err);
      res.status(503).json({
        error: "Chain read failed",
        retryAfter: 30,
        timestamp: new Date().toISOString(),
      });
    }
  }
);

// ─── GET /api/probe-feed (FREE, SSE) ───────────────────────────────────────

app.get("/api/probe-feed", (req, res) => {
  // Set SSE headers
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no"); // Disable nginx buffering
  res.flushHeaders();

  // Subscribe to on-chain ProbeRecorded events
  const contract = reader.getContract();

  const onProbeRecorded = (
    serviceAddress: string,
    success: boolean,
    latencyMs: bigint,
    qualityBps: bigint,
    txRef: string,
    event: any
  ) => {
    try {
      const data = {
        serviceAddress,
        success,
        latencyMs: Number(latencyMs),
        qualityBps: Number(qualityBps),
        txRef,
        txHash: event.log?.transactionHash || null,
        blockNumber: event.log?.blockNumber || null,
        timestamp: Date.now(),
      };
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    } catch (writeErr) {
      // EPIPE or similar — client disconnected
      cleanup();
    }
  };

  // Set up event listener
  contract.on("ProbeRecorded", onProbeRecorded);

  // Heartbeat every 30 seconds
  const heartbeat = setInterval(() => {
    try {
      res.write(": heartbeat\n\n");
    } catch {
      cleanup();
    }
  }, 30_000);

  // Clean up on client disconnect
  const cleanup = () => {
    contract.off("ProbeRecorded", onProbeRecorded);
    clearInterval(heartbeat);
    if (!res.writableEnded) {
      res.end();
    }
  };

  req.on("close", () => {
    cleanup();
  });

  // Send initial connection event
  res.write(`data: ${JSON.stringify({ type: "connected", timestamp: Date.now() })}\n\n`);
});

// ─── GET /api/stats (FREE) ─────────────────────────────────────────────────

app.get("/api/stats", async (_req, res) => {
  try {
    const services = await reader.getAllServiceScores();

    const totalServices = services.length;
    const healthyServices = services.filter((s) => s.isHealthy).length;
    const totalProbes = services.reduce((sum, s) => sum + s.totalProbes, 0);

    // Average reliability across all services with probes
    const servicesWithProbes = services.filter((s) => s.totalProbes > 0);
    const avgNetworkReliability =
      servicesWithProbes.length > 0
        ? Math.round(
            (servicesWithProbes.reduce((sum, s) => sum + s.reliability, 0) /
              servicesWithProbes.length) *
              100
          ) / 100
        : 0;

    // Average latency across all services with probes
    const avgNetworkLatency =
      servicesWithProbes.length > 0
        ? Math.round(
            servicesWithProbes.reduce((sum, s) => sum + s.avgLatency, 0) /
              servicesWithProbes.length
          )
        : 0;

    res.setHeader("Cache-Control", "public, max-age=30");
    res.json({
      totalServices,
      totalProbes,
      healthyServices,
      avgNetworkReliability,
      avgNetworkLatency,
      lastUpdated: new Date().toISOString(),
    });
  } catch (err) {
    console.error("Error fetching stats:", err);
    res.status(503).json({
      error: "Chain read failed",
      retryAfter: 30,
      timestamp: new Date().toISOString(),
    });
  }
});

// ─── 404 Catch-All ─────────────────────────────────────────────────────────

app.use((_req, res) => {
  res.status(404).json({
    error: "Not found. Available endpoints: GET /health, GET /api/services, GET /api/services/:address, POST /api/recommend, GET /api/report/:address, GET /api/probe-feed, GET /api/stats",
    timestamp: new Date().toISOString(),
    service: "registry-api",
  });
});

// ─── Start Server ───────────────────────────────────────────────────────────

const server = app.listen(PORT, () => {
  console.log(`[NetAgent Registry] Service started on port ${PORT}`);
  console.log(`  Health check:        http://localhost:${PORT}/health`);
  console.log(`  Services list:       http://localhost:${PORT}/api/services`);
  console.log(`  Service detail:      http://localhost:${PORT}/api/services/:address`);
  console.log(`  Recommend (paid):    POST http://localhost:${PORT}/api/recommend`);
  console.log(`  Report (paid):       GET http://localhost:${PORT}/api/report/:address`);
  console.log(`  Probe feed (SSE):    http://localhost:${PORT}/api/probe-feed`);
  console.log(`  Stats:               http://localhost:${PORT}/api/stats`);
  console.log(`  Contract:            ${process.env.REPUTATION_CONTRACT_ADDRESS}`);
  console.log(`  Recommend price:     ${RECOMMEND_PRICE.toString()} wei KXUSD`);
  console.log(`  Report price:        ${REPORT_PRICE.toString()} wei KXUSD`);
});

// ─── Graceful Shutdown ─────────────────────────────────────────────────────

function gracefulShutdown(signal: string): void {
  console.log(`\n[NetAgent Registry] Received ${signal}, shutting down gracefully...`);
  server.close(() => {
    console.log("[NetAgent Registry] HTTP server closed.");
    process.exit(0);
  });

  setTimeout(() => {
    console.error("[NetAgent Registry] Forced shutdown after timeout.");
    process.exit(1);
  }, 10000);
}

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));
