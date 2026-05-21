import { ethers } from "hardhat";
import * as fs from "fs";
import * as path from "path";

/**
 * Deploy NetAgentReputation to Kite AI testnet.
 *
 * Post-deploy steps:
 *   1. Authorize the probe agent address
 *   2. Register 3 initial services (data-extract, fact-check, buzzshield)
 *   3. Write the contract address back to the root .env file
 *   4. Print KiteScan verification instructions
 */
async function main(): Promise<void> {
  const [deployer] = await ethers.getSigners();
  console.log("═══════════════════════════════════════════════════════════");
  console.log("  NetAgent Reputation — Deploy to Kite AI Testnet");
  console.log("═══════════════════════════════════════════════════════════");
  console.log(`  Deployer: ${deployer.address}`);
  console.log(
    `  Balance:  ${ethers.formatEther(await ethers.provider.getBalance(deployer.address))} ETH`
  );
  console.log(`  Chain ID: ${(await ethers.provider.getNetwork()).chainId}`);
  console.log("───────────────────────────────────────────────────────────");

  // ── Step 1: Deploy contract ──────────────────────────────────────────────
  console.log("\n[1/5] Deploying NetAgentReputation...");

  const NetAgentReputation = await ethers.getContractFactory(
    "NetAgentReputation"
  );
  const reputation = await NetAgentReputation.deploy();
  await reputation.waitForDeployment();

  const contractAddress = await reputation.getAddress();
  console.log(`  ✓ Deployed to: ${contractAddress}`);

  // ── Step 2: Authorize probe agent ────────────────────────────────────────
  const probeAgentAddress = process.env.PROBE_AGENT_ADDRESS;
  if (probeAgentAddress && probeAgentAddress !== "") {
    console.log(`\n[2/5] Authorizing probe agent: ${probeAgentAddress}...`);
    try {
      const txAuth = await reputation.authorizeProbe(probeAgentAddress);
      await txAuth.wait();
      console.log("  ✓ Probe agent authorized");
    } catch (err) {
      console.error(
        `  ✗ Failed to authorize probe agent: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  } else {
    console.log("\n[2/5] Skipping probe authorization (PROBE_AGENT_ADDRESS not set)");
  }

  // ── Step 3: Register initial services ────────────────────────────────────
  const servicesToRegister = [
    {
      walletEnv: "DATA_EXTRACT_WALLET",
      name: "DataExtract",
      endpoint: process.env.DATA_EXTRACT_URL || "https://data-extract.vercel.app",
      category: "data",
    },
    {
      walletEnv: "FACT_CHECK_WALLET",
      name: "FactCheck",
      endpoint: process.env.FACT_CHECK_URL || "https://fact-check.vercel.app",
      category: "ai",
    },
    {
      walletEnv: "BUZZSHIELD_WALLET",
      name: "BuzzShield",
      endpoint: "https://buzzshield.vercel.app",
      category: "compliance",
    },
  ];

  console.log("\n[3/5] Registering initial services...");
  for (const svc of servicesToRegister) {
    const wallet = process.env[svc.walletEnv];
    if (!wallet || wallet === "") {
      console.log(`  ⚠ Skipping ${svc.name} (${svc.walletEnv} not set)`);
      continue;
    }
    try {
      const txReg = await reputation.registerService(
        wallet,
        svc.name,
        svc.endpoint,
        svc.category,
        wallet // payment wallet same as service address
      );
      await txReg.wait();
      console.log(`  ✓ Registered ${svc.name} at ${wallet}`);
    } catch (err) {
      console.error(
        `  ✗ Failed to register ${svc.name}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  // ── Step 4: Write contract address to .env ───────────────────────────────
  console.log("\n[4/5] Writing contract address to .env...");
  try {
    const envPath = path.resolve(__dirname, "../../.env");
    let envContent = "";

    if (fs.existsSync(envPath)) {
      envContent = fs.readFileSync(envPath, "utf-8");
    }

    // Replace or append REPUTATION_CONTRACT_ADDRESS
    const lines = envContent.split("\n");
    let found = false;
    const updatedLines = lines.map((line) => {
      if (line.startsWith("REPUTATION_CONTRACT_ADDRESS=")) {
        found = true;
        return `REPUTATION_CONTRACT_ADDRESS=${contractAddress}`;
      }
      if (line.startsWith("NEXT_PUBLIC_REPUTATION_CONTRACT=")) {
        return `NEXT_PUBLIC_REPUTATION_CONTRACT=${contractAddress}`;
      }
      return line;
    });

    if (!found) {
      updatedLines.push(`REPUTATION_CONTRACT_ADDRESS=${contractAddress}`);
    }

    // Also ensure NEXT_PUBLIC_REPUTATION_CONTRACT is set
    const hasPublicEnv = updatedLines.some((line) =>
      line.startsWith("NEXT_PUBLIC_REPUTATION_CONTRACT=")
    );
    if (!hasPublicEnv) {
      updatedLines.push(`NEXT_PUBLIC_REPUTATION_CONTRACT=${contractAddress}`);
    }

    fs.writeFileSync(envPath, updatedLines.join("\n"), "utf-8");
    console.log(`  ✓ Updated ${envPath}`);
  } catch (err) {
    console.error(
      `  ✗ Failed to update .env: ${err instanceof Error ? err.message : String(err)}`
    );
    console.log(`  → Set manually: REPUTATION_CONTRACT_ADDRESS=${contractAddress}`);
  }

  // ── Step 5: Print verification instructions ──────────────────────────────
  console.log("\n[5/5] Verification instructions for KiteScan:");
  console.log("───────────────────────────────────────────────────────────");
  console.log(`  Contract: ${contractAddress}`);
  console.log(`  Explorer: ${process.env.KITE_EXPLORER_URL || "https://testnet.kitescan.ai"}`);
  console.log(`  Verify command:`);
  console.log(
    `  npx hardhat verify --network kite-testnet ${contractAddress}`
  );
  console.log("═══════════════════════════════════════════════════════════");
  console.log("  Deployment complete!");
  console.log("═══════════════════════════════════════════════════════════");
}

main().catch((error) => {
  console.error("Deployment failed:", error);
  process.exitCode = 1;
});
