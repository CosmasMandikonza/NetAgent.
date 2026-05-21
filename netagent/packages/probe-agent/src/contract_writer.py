"""Contract writer for the NetAgent Probe Agent.

Writes probe results to the on-chain NetAgentReputation contract and reads
service scores for dashboard display.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Optional

import backoff
from web3 import Web3
from web3.contract import Contract
from web3.exceptions import TimeExhausted


# ─── Error Classes ──────────────────────────────────────────────────────────


class ContractWriteError(Exception):
    """Raised when a contract write transaction fails."""

    pass


class ContractReadError(Exception):
    """Raised when a contract read call fails."""

    pass


# ─── Contract Writer ────────────────────────────────────────────────────────


class ContractWriter:
    """Writes probe results to the NetAgentReputation smart contract."""

    def __init__(self, rpc_url: str, private_key: str, contract_address: str) -> None:
        self.w3 = Web3(Web3.HTTPProvider(rpc_url))
        self.private_key = private_key
        self.contract_address = Web3.to_checksum_address(contract_address)

        # Derive account address from private key
        self.account = self.w3.eth.account.from_key(private_key)
        self.address = self.account.address

        # Load ABI
        self.contract = self._load_contract()

    def _load_contract(self) -> Contract:
        """Load the contract instance from ABI file."""
        abi_path = Path(__file__).parent.parent / "abi" / "NetAgentReputation.json"

        if not abi_path.exists():
            raise ContractReadError(
                f"ABI file not found at {abi_path}. "
                f"Copy it from packages/contracts/artifacts/"
            )

        with open(abi_path) as f:
            abi_data = json.load(f)

        abi = abi_data if isinstance(abi_data, list) else abi_data.get("abi", abi_data)

        return self.w3.eth.contract(
            address=self.contract_address,
            abi=abi,
        )

    @backoff.on_exception(
        backoff.expo,
        (ContractWriteError, Exception),
        max_tries=3,
        max_time=60,
        giveup=lambda e: isinstance(e, ContractWriteError) and "Transaction reverted" in str(e),
    )
    async def record_probe(
        self,
        service_address: str,
        success: bool,
        latency_ms: int,
        quality_bps: int,
        tx_ref: str,
    ) -> str:
        """Record a probe result on-chain.

        Args:
            service_address: Checksummed address of the probed service
            success: Whether the probe was successful
            latency_ms: Response latency in milliseconds
            quality_bps: Quality score in basis points (0-10000)
            tx_ref: Transaction reference string (hashed to bytes32)

        Returns:
            Transaction hash as hex string

        Raises:
            ContractWriteError: If the transaction fails or reverts
        """
        try:
            checksum_address = Web3.to_checksum_address(service_address)

            # Build the transaction
            tx_ref_bytes32 = self.w3.keccak(text=tx_ref)

            txn = self.contract.functions.recordProbe(
                checksum_address,
                success,
                latency_ms,
                quality_bps,
                tx_ref_bytes32,
            ).build_transaction(
                {
                    "from": self.address,
                    "nonce": self.w3.eth.get_transaction_count(self.address),
                    "gasPrice": int(self.w3.eth.gas_price * 1.1),
                }
            )

            # Estimate gas with 20% buffer
            try:
                estimated_gas = self.w3.eth.estimate_gas(txn)
                txn["gas"] = int(estimated_gas * 1.2)
            except Exception as e:
                # If estimation fails, use a safe default
                txn["gas"] = 150000
                print(f"[WARN] Gas estimation failed ({e}), using default 150000")

            # Sign and send
            signed_txn = self.w3.eth.account.sign_transaction(
                txn, self.private_key
            )
            tx_hash = self.w3.eth.send_raw_transaction(signed_txn.raw_transaction)

            # Wait for receipt (timeout=60s, poll_latency=2s)
            receipt = self.w3.eth.wait_for_transaction_receipt(
                tx_hash, timeout=60, poll_latency=2
            )

            # Check status
            if receipt["status"] == 0:
                raise ContractWriteError(
                    f"Transaction reverted: {tx_hash.hex()}"
                )

            return tx_hash.hex()

        except ContractWriteError:
            raise
        except TimeExhausted:
            raise ContractWriteError(
                f"Transaction {tx_hash.hex() if 'tx_hash' in dir() else 'unknown'} "
                f"not confirmed within 60 seconds"
            )
        except Exception as e:
            raise ContractWriteError(f"Failed to record probe: {e}") from e

    async def get_all_service_scores(self) -> list[dict]:
        """Read all registered services and their scores from the contract.

        Returns:
            List of dicts with service address, name, composite score, and health status

        Raises:
            ContractReadError: If the contract read fails
        """
        try:
            # Get all service addresses
            service_addresses = self.contract.functions.getAllServices().call()

            results: list[dict] = []
            for addr in service_addresses:
                try:
                    checksum_addr = Web3.to_checksum_address(addr)
                    record, stats, score = self.contract.functions.getServiceFull(
                        checksum_addr
                    ).call()

                    results.append(
                        {
                            "address": checksum_addr,
                            "name": record[0],  # name
                            "endpoint": record[1],  # endpoint
                            "category": record[2],  # category
                            "wallet": record[3],  # wallet
                            "active": record[4],  # active
                            "total_probes": stats[0],
                            "success_count": stats[1],
                            "total_latency_ms": stats[2],
                            "total_quality_bps": stats[3],
                            "last_probe_time": stats[4],
                            "composite_score": score,
                        }
                    )
                except Exception as e:
                    print(f"[WARN] Could not read score for {addr}: {e}")

            return results

        except Exception as e:
            raise ContractReadError(f"Failed to read service scores: {e}") from e
