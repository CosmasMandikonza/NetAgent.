"""Configuration for the NetAgent Probe Agent.

Reads all required environment variables and provides typed access via
the Config and ServiceConfig dataclasses.
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from dotenv import load_dotenv

load_dotenv()

# ─── Constants ──────────────────────────────────────────────────────────────

KXUSD_ADDRESS = "0x1b7425d288ea676FCBc65c29711fccF0B6D5c293"
KITE_CHAIN_ID = 2368

# ─── ServiceConfig ──────────────────────────────────────────────────────────


@dataclass
class ServiceConfig:
    """Configuration for a single service to probe."""

    address: str
    name: str
    endpoint: str
    price_wei: int
    wallet: str

    def __post_init__(self) -> None:
        # Ensure address and wallet are checksummed
        try:
            from web3 import Web3

            self.address = Web3.to_checksum_address(self.address)
            self.wallet = Web3.to_checksum_address(self.wallet)
        except Exception:
            pass  # Web3 may not be available at import time; validated later


# ─── Default Service Configs ────────────────────────────────────────────────

DEFAULT_SERVICES: list[dict] = [
    {
        "address": "0x0000000000000000000000000000000000000001",
        "name": "DataExtract",
        "endpoint": "http://localhost:3001",
        "price_wei": 10000000000000000,  # 0.01 KXUSD
        "wallet": "0x0000000000000000000000000000000000000001",
    },
    {
        "address": "0x0000000000000000000000000000000000000002",
        "name": "FactCheck",
        "endpoint": "http://localhost:3002",
        "price_wei": 5000000000000000,  # 0.005 KXUSD
        "wallet": "0x0000000000000000000000000000000000000002",
    },
]


# ─── Config ─────────────────────────────────────────────────────────────────


@dataclass
class Config:
    """Top-level configuration for the probe agent."""

    kite_rpc_url: str
    probe_private_key: str
    reputation_contract_address: str
    probe_interval_seconds: int = 60
    max_concurrent_probes: int = 3
    services: list[ServiceConfig] = field(default_factory=list)

    def __post_init__(self) -> None:
        # Validate probe interval minimum
        if self.probe_interval_seconds < 10:
            raise ValueError(
                f"PROBE_INTERVAL_SECONDS must be at least 10, got {self.probe_interval_seconds}"
            )

        # Validate contract address is a valid checksum address
        try:
            from web3 import Web3

            self.reputation_contract_address = Web3.to_checksum_address(
                self.reputation_contract_address
            )
        except ValueError as e:
            raise ValueError(
                f"REPUTATION_CONTRACT_ADDRESS is not a valid address: "
                f"{self.reputation_contract_address} — {e}"
            ) from e

        # Validate RPC URL
        if not self.kite_rpc_url.startswith(("http://", "https://")):
            raise ValueError(
                f"KITE_RPC_URL must start with http:// or https://, got {self.kite_rpc_url}"
            )

    @classmethod
    def from_env(cls) -> "Config":
        """Create a Config instance from environment variables.

        Raises ValueError with a specific message if any required variable is missing.
        """
        # Required variables
        kite_rpc_url = os.environ.get("KITE_RPC_URL", "").strip()
        probe_private_key = os.environ.get("PROBE_PRIVATE_KEY", "").strip()
        reputation_contract_address = os.environ.get(
            "REPUTATION_CONTRACT_ADDRESS", ""
        ).strip()

        missing: list[str] = []
        if not kite_rpc_url:
            missing.append("KITE_RPC_URL")
        if not probe_private_key:
            missing.append("PROBE_PRIVATE_KEY")
        if not reputation_contract_address:
            missing.append("REPUTATION_CONTRACT_ADDRESS")

        if missing:
            raise ValueError(
                f"Missing required environment variables: {', '.join(missing)}. "
                f"Set them in .env or export them before running the agent."
            )

        # Optional variables with defaults
        probe_interval_seconds = int(
            os.environ.get("PROBE_INTERVAL_SECONDS", "60")
        )
        max_concurrent_probes = int(
            os.environ.get("MAX_CONCURRENT_PROBES", "3")
        )

        # Parse service configurations
        services = _parse_service_configs()

        return cls(
            kite_rpc_url=kite_rpc_url,
            probe_private_key=probe_private_key,
            reputation_contract_address=reputation_contract_address,
            probe_interval_seconds=probe_interval_seconds,
            max_concurrent_probes=max_concurrent_probes,
            services=services,
        )


def _parse_service_configs() -> list[ServiceConfig]:
    """Parse SERVICE_CONFIGS from environment variable or fall back to defaults."""
    raw = os.environ.get("SERVICE_CONFIGS", "").strip()

    if raw:
        try:
            configs = json.loads(raw)
        except json.JSONDecodeError as e:
            raise ValueError(
                f"SERVICE_CONFIGS is not valid JSON: {e}"
            ) from e

        if not isinstance(configs, list):
            raise ValueError("SERVICE_CONFIGS must be a JSON array")

        services: list[ServiceConfig] = []
        for i, cfg in enumerate(configs):
            if not isinstance(cfg, dict):
                raise ValueError(f"SERVICE_CONFIGS[{i}] must be a JSON object")
            try:
                services.append(
                    ServiceConfig(
                        address=cfg["address"],
                        name=cfg["name"],
                        endpoint=cfg["endpoint"],
                        price_wei=int(cfg["price_wei"]),
                        wallet=cfg["wallet"],
                    )
                )
            except KeyError as e:
                raise ValueError(
                    f"SERVICE_CONFIGS[{i}] missing required field: {e}"
                ) from e
        return services

    # Fall back to hardcoded defaults
    return [
        ServiceConfig(
            address=c["address"],
            name=c["name"],
            endpoint=c["endpoint"],
            price_wei=c["price_wei"],
            wallet=c["wallet"],
        )
        for c in DEFAULT_SERVICES
    ]
