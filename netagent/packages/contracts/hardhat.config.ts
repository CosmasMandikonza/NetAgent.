import type { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import * as dotenv from "dotenv";

dotenv.config({ path: "../../.env" });

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
      evmVersion: "paris",
    },
  },

  networks: {
    "kite-testnet": {
      url: process.env.KITE_RPC_URL || "https://rpc-testnet.gokite.ai",
      chainId: 2368,
      accounts: process.env.PROBE_AGENT_PRIVATE_KEY
        ? [process.env.PROBE_AGENT_PRIVATE_KEY]
        : [],
    },
  },
};

export default config;
