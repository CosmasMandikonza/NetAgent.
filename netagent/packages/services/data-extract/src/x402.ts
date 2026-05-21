import { Request, Response, NextFunction } from "express";
import { ethers } from "ethers";

// ─── Constants ──────────────────────────────────────────────────────────────

const KXUSD_ADDRESS = "0x1b7425d288ea676FCBc65c29711fccF0B6D5c293";
const KITE_CHAIN_ID = 2368;
const PIEVERSE_FACILITATOR_URL =
  process.env.PIEVERSE_FACILITATOR_URL || "https://x402.pieverse.io";

// ─── EIP-712 Domain & Types for EIP-3009 ───────────────────────────────────

const EIP712_DOMAIN = {
  name: "KXUSD",
  version: "1",
  chainId: KITE_CHAIN_ID,
  verifyingContract: KXUSD_ADDRESS,
};

const EIP3009_TYPES = {
  TransferWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
};

// ─── Nonce Tracking (LRU double-spend protection) ──────────────────────────

const usedNonces: Set<string> = new Set();
const nonceOrder: string[] = []; // Tracks insertion order for LRU eviction
const MAX_NONCE_CACHE = 1000;

function markNonceUsed(nonce: string): void {
  if (usedNonces.has(nonce)) return;
  usedNonces.add(nonce);
  nonceOrder.push(nonce);
  // LRU eviction: remove oldest nonces when cache exceeds limit
  while (usedNonces.size > MAX_NONCE_CACHE && nonceOrder.length > 0) {
    const oldest = nonceOrder.shift()!;
    usedNonces.delete(oldest);
  }
}

function isNonceUsed(nonce: string): boolean {
  return usedNonces.has(nonce);
}

// ─── Payment Payload Types ─────────────────────────────────────────────────

interface PaymentPayloadField {
  from: string;
  to: string;
  value: string;
  validAfter: string;
  validBefore: string;
  nonce: string;
  v: number;
  r: string;
  s: string;
}

interface PaymentPayload {
  scheme: string;
  network: string;
  payload: PaymentPayloadField;
}

// ─── Output Schema for x402 Discovery ──────────────────────────────────────

const OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    query: { type: "string", description: "The search query that was executed" },
    results: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          snippet: { type: "string" },
          source: { type: "string" },
          relevanceScore: { type: "number" },
        },
      },
    },
    extractedAt: { type: "string", format: "date-time" },
    processingMs: { type: "number" },
  },
};

// ─── Build 402 Payment Required Response ───────────────────────────────────

export function buildPaymentRequired(
  req: Request,
  price: bigint,
  wallet: string,
  url: string
): object {
  return {
    accepts: [
      {
        scheme: "gokite-aa",
        network: "kite-testnet",
        maxAmountRequired: price.toString(),
        resource: url,
        description: "DataExtract — structured web data extraction service",
        mimeType: "application/json",
        outputSchema: OUTPUT_SCHEMA,
        payTo: wallet,
        maxTimeoutSeconds: 300,
        asset: KXUSD_ADDRESS,
        extra: null,
        merchantName: "NetAgent DataExtract",
      },
    ],
    x402Version: 1,
  };
}

// ─── Verify Payment ────────────────────────────────────────────────────────

export async function verifyPayment(
  xPaymentHeader: string,
  expectedAmount: bigint,
  resourceUrl: string
): Promise<{ valid: boolean; txHash?: string; error?: string }> {
  // Step 1: Decode base64 X-PAYMENT header to JSON
  let decoded: PaymentPayload;
  try {
    const jsonStr = Buffer.from(xPaymentHeader, "base64").toString("utf-8");
    decoded = JSON.parse(jsonStr);
  } catch {
    return { valid: false, error: "Invalid X-PAYMENT header: malformed base64 or JSON" };
  }

  // Step 2: Extract and validate payment payload structure
  const { scheme, network, payload } = decoded;
  if (!payload || !scheme || !network) {
    return { valid: false, error: "Missing required payment payload fields" };
  }

  // Step 3: Validate scheme and network
  if (scheme !== "gokite-aa") {
    return { valid: false, error: `Unsupported scheme: ${scheme}. Expected gokite-aa` };
  }
  if (network !== "kite-testnet") {
    return { valid: false, error: `Unsupported network: ${network}. Expected kite-testnet` };
  }

  // Step 4: Validate recipient address matches service wallet
  const serviceWallet = process.env.DATA_EXTRACT_WALLET;
  if (!serviceWallet) {
    return { valid: false, error: "Service wallet not configured" };
  }
  if (payload.to.toLowerCase() !== serviceWallet.toLowerCase()) {
    return {
      valid: false,
      error: `Payment recipient mismatch. Expected ${serviceWallet}, got ${payload.to}`,
    };
  }

  // Step 5: Validate payment amount
  let paymentValue: bigint;
  try {
    paymentValue = BigInt(payload.value);
  } catch {
    return { valid: false, error: "Invalid payment value: not a valid integer" };
  }
  if (paymentValue < expectedAmount) {
    return {
      valid: false,
      error: `Insufficient payment. Expected ${expectedAmount}, got ${paymentValue}`,
    };
  }

  // Step 6: Validate validBefore is in the future
  const validBefore = Number(payload.validBefore);
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (validBefore <= nowSeconds) {
    return { valid: false, error: "Payment authorization expired" };
  }

  // Step 6b: Double-spend protection — check nonce
  if (isNonceUsed(payload.nonce)) {
    return { valid: false, error: "Nonce already used" };
  }

  // Step 7: Try Pieverse /v2/verify first
  try {
    const facilitatorResponse = await fetch(
      `${PIEVERSE_FACILITATOR_URL}/v2/verify`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentPayload: decoded,
          paymentRequirements: {
            scheme: "gokite-aa",
            network: "kite-testnet",
            maxAmountRequired: expectedAmount.toString(),
            resource: resourceUrl,
            payTo: serviceWallet,
            asset: KXUSD_ADDRESS,
          },
        }),
        signal: AbortSignal.timeout(8000), // 8 second timeout
      }
    );

    if (facilitatorResponse.ok) {
      const result = (await facilitatorResponse.json()) as {
        valid?: boolean;
        isValid?: boolean;
        txHash?: string;
      };
      if (result.valid === true || result.isValid === true) {
        markNonceUsed(payload.nonce);
        return {
          valid: true,
          txHash: result.txHash || `pieverse-${payload.nonce.slice(0, 16)}`,
        };
      }
      return { valid: false, error: "Facilitator rejected payment" };
    }

    // 5xx from Pieverse → fall back to local verification
    if (facilitatorResponse.status >= 500) {
      console.warn(
        `Pieverse returned ${facilitatorResponse.status}, falling back to local EIP-3009 verification`
      );
    } else {
      // 4xx means the facilitator intentionally rejected — don't fall back
      const errBody = await facilitatorResponse.text();
      return {
        valid: false,
        error: `Facilitator rejected payment: ${facilitatorResponse.status} — ${errBody}`,
      };
    }
  } catch (err) {
    // Network error → fall back to local verification
    console.warn(
      "Pieverse facilitator unreachable, falling back to local EIP-3009 verification:",
      err instanceof Error ? err.message : String(err)
    );
  }

  // Step 8: Local EIP-3009 signature verification using ethers.js
  try {
    // Reconstruct the EIP-712 typed data
    const typedData = {
      domain: EIP712_DOMAIN,
      types: EIP3009_TYPES,
      primaryType: "TransferWithAuthorization",
      message: {
        from: payload.from,
        to: payload.to,
        value: payload.value,
        validAfter: payload.validAfter,
        validBefore: payload.validBefore,
        nonce: payload.nonce,
      },
    };

    // Compute the EIP-712 hash
    const typedDataHash = ethers.TypedDataEncoder.hash(
      typedData.domain,
      typedData.types,
      typedData.message
    );

    // Recover signer from the EIP-3009 signature (v, r, s)
    const signature = ethers.Signature.from({
      v: payload.v,
      r: payload.r,
      s: payload.s,
    });

    const recoveredAddress = ethers.verifyMessage(
      ethers.getBytes(typedDataHash),
      signature
    );

    // Verify the recovered signer matches the 'from' address
    if (recoveredAddress.toLowerCase() !== payload.from.toLowerCase()) {
      return {
        valid: false,
        error: `Signature mismatch: recovered ${recoveredAddress}, expected ${payload.from}`,
      };
    }

    // Step 9: Local verify succeeded
    markNonceUsed(payload.nonce);
    return { valid: true, txHash: `local-${payload.nonce}` };
  } catch (err) {
    // Step 10: Any failure in local verification
    const message = err instanceof Error ? err.message : String(err);
    return { valid: false, error: `Local EIP-3009 verification failed: ${message}` };
  }
}

// ─── Express Middleware: requirePayment ─────────────────────────────────────

export function requirePayment(price: bigint) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const xPaymentHeader = req.headers["x-payment"] as string | undefined;

    // No X-PAYMENT header → return 402 with payment requirements
    // Even if Authorization header is present, still require x402 payment
    if (!xPaymentHeader) {
      const resourceUrl = `${req.protocol}://${req.get("host")}${req.originalUrl}`;
      const body = buildPaymentRequired(
        req,
        price,
        process.env.DATA_EXTRACT_WALLET || "0x0000000000000000000000000000000000000000",
        resourceUrl
      );
      res.status(402).json(body);
      return;
    }

    // Verify the payment
    const resourceUrl = `${req.protocol}://${req.get("host")}${req.originalUrl}`;
    verifyPayment(xPaymentHeader, price, resourceUrl)
      .then((result) => {
        if (!result.valid) {
          const body = buildPaymentRequired(
            req,
            price,
            process.env.DATA_EXTRACT_WALLET || "0x0000000000000000000000000000000000000000",
            resourceUrl
          );
          res.status(402).json({
            ...body,
            error: result.error,
          });
          return;
        }

        // Payment valid — attach verification info to request
        (req as any).paymentVerified = true;
        (req as any).paymentTxRef = result.txHash;
        next();
      })
      .catch((err) => {
        console.error("Unexpected error in requirePayment middleware:", err);
        res.status(500).json({
          error: "Internal error during payment verification",
          timestamp: new Date().toISOString(),
          service: "data-extract",
        });
      });
  };
}
