import { ethers } from "ethers";

// ─── Reputation Contract ABI (only recordProbe function) ────────────────────

const REPUTATION_ABI = [
  "function recordProbe(address serviceAddress, bool success, uint256 latencyMs, uint256 qualityBps, bytes32 referenceId) external",
];

// ─── Cached Provider + Signer ──────────────────────────────────────────────

let cachedProvider: ethers.JsonRpcProvider | null = null;
let cachedSigner: ethers.Wallet | null = null;

function getSigner(): ethers.Wallet | null {
  if (cachedSigner) return cachedSigner;

  const rpcUrl = process.env.KITE_RPC_URL;
  const privateKey = process.env.DATA_EXTRACT_PRIVATE_KEY;

  if (!rpcUrl || !privateKey) {
    return null;
  }

  try {
    cachedProvider = new ethers.JsonRpcProvider(rpcUrl);
    cachedSigner = new ethers.Wallet(privateKey, cachedProvider);
    return cachedSigner;
  } catch (err) {
    console.error("Failed to initialize chain signer:", err);
    return null;
  }
}

// ─── Log Probe to Reputation Contract ──────────────────────────────────────

/**
 * Logs a probe result to the NetAgent Reputation contract on-chain.
 *
 * This function is fire-and-forget: it never blocks the main response path
 * and swallows all errors (logging them to console.error only).
 *
 * Before attempting the transaction, it validates that the
 * REPUTATION_CONTRACT_ADDRESS environment variable is set.
 *
 * @param serviceAddress - The on-chain address of the service that was probed
 * @param success - Whether the probe was successful
 * @param latencyMs - Response latency in milliseconds
 * @param qualityBps - Quality score in basis points (0-10000)
 * @param txRef - Transaction reference string (hashed to bytes32 on-chain)
 */
export async function logProbeToContract(
  serviceAddress: string,
  success: boolean,
  latencyMs: number,
  qualityBps: number,
  txRef: string
): Promise<void> {
  // Validate contract address is set
  const contractAddress = process.env.REPUTATION_CONTRACT_ADDRESS;
  if (!contractAddress) {
    console.warn(
      "REPUTATION_CONTRACT_ADDRESS not set — skipping on-chain probe logging"
    );
    return;
  }

  const signer = getSigner();
  if (!signer) {
    console.warn(
      "Chain signer not available (missing KITE_RPC_URL or DATA_EXTRACT_PRIVATE_KEY) — skipping probe logging"
    );
    return;
  }

  try {
    const contract = new ethers.Contract(
      contractAddress,
      REPUTATION_ABI,
      signer
    );

    // Hash the txRef to a bytes32 for on-chain storage
    const referenceId = ethers.id(txRef);

    // Estimate gas and send transaction
    const tx = await contract.recordProbe(
      serviceAddress,
      success,
      latencyMs,
      qualityBps,
      referenceId,
      {
        gasLimit: 100000, // Safe gas limit for this function
      }
    );

    console.info(
      `Probe logged to chain: service=${serviceAddress} success=${success} latency=${latencyMs}ms quality=${qualityBps}bps txHash=${tx.hash}`
    );

    // Wait for 1 confirmation in the background (don't block)
    tx.wait(1).then((receipt: ethers.TransactionReceipt | null) => {
      if (receipt && receipt.status === 1) {
        console.info(`Probe tx confirmed: ${tx.hash}`);
      } else {
        console.warn(`Probe tx may have failed: ${tx.hash}`);
      }
    }).catch((err: unknown) => {
      console.error(`Error waiting for probe tx confirmation: ${err}`);
    });
  } catch (err) {
    // Swallow errors — never block the main response
    console.error(
      "Failed to log probe to reputation contract:",
      err instanceof Error ? err.message : String(err)
    );
  }
}
