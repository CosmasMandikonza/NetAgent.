"""x402 payment client for the NetAgent Probe Agent.

Implements the full x402 flow: request → 402 → EIP-3009 signature → paid request → response.
Uses eth_account for EIP-712 typed data signing and aiohttp for async HTTP.
"""

from __future__ import annotations

import asyncio
import base64
import json
import os
import time
from dataclasses import dataclass
from typing import Optional

import aiohttp
from eth_account import Account
from eth_account.messages import encode_typed_data
from web3 import Web3

# ─── Constants ──────────────────────────────────────────────────────────────

KXUSD_ADDRESS = "0x1b7425d288ea676FCBc65c29711fccF0B6D5c293"
KITE_CHAIN_ID = 2368

# ─── EIP-712 Domain for KXUSD EIP-3009 ─────────────────────────────────────

EIP712_DOMAIN = {
    "name": "KXUSD",
    "version": "1",
    "chainId": KITE_CHAIN_ID,
    "verifyingContract": KXUSD_ADDRESS,
}

EIP3009_TYPES = {
    "EIP712Domain": [
        {"name": "name", "type": "string"},
        {"name": "version", "type": "string"},
        {"name": "chainId", "type": "uint256"},
        {"name": "verifyingContract", "type": "address"},
    ],
    "TransferWithAuthorization": [
        {"name": "from", "type": "address"},
        {"name": "to", "type": "address"},
        {"name": "value", "type": "uint256"},
        {"name": "validAfter", "type": "uint256"},
        {"name": "validBefore", "type": "uint256"},
        {"name": "nonce", "type": "bytes32"},
    ],
}

# ─── ProbeResponse ──────────────────────────────────────────────────────────


@dataclass
class ProbeResponse:
    """Result of probing a single service endpoint."""

    success: bool
    latency_ms: int
    quality_bps: int
    tx_ref: str
    error: Optional[str] = None
    status_code: Optional[int] = None
    response_data: Optional[dict] = None


# ─── X402Client ─────────────────────────────────────────────────────────────


class X402Client:
    """Async client implementing the x402 payment protocol with EIP-3009 signing."""

    def __init__(self, private_key: str, kite_rpc: str) -> None:
        self.private_key = private_key
        self.kite_rpc = kite_rpc

        # Derive the probe agent's address from the private key
        self.account = Account.from_key(private_key)
        self.address = self.account.address

        # Initialize web3 for any on-chain reads
        self.w3 = Web3(Web3.HTTPProvider(kite_rpc))

    async def probe_service(
        self,
        endpoint: str,
        payload: dict,
        price_wei: int,
        service_wallet: str,
    ) -> ProbeResponse:
        """Probe a service using the x402 payment flow.

        Steps:
        1. Make initial request to endpoint
        2. If 402: extract payment requirements, sign EIP-3009, retry with X-PAYMENT
        3. Measure latency and assess quality of response

        Args:
            endpoint: Full URL to probe (e.g., http://localhost:3001/api/extract?q=test)
            payload: Request body dict (for POST) or None (for GET)
            price_wei: Expected price in wei for the KXUSD payment
            service_wallet: Recipient wallet address for the payment

        Returns:
            ProbeResponse with success status, latency, quality score, and tx reference
        """
        start_time = time.perf_counter()
        tx_ref = f"probe-{int(time.time())}-{self.address[-6:]}"

        try:
            async with aiohttp.ClientSession() as session:
                # Step 1: Initial request (expect 402)
                timeout = aiohttp.ClientTimeout(total=10)
                async with session.get(
                    endpoint,
                    timeout=timeout,
                    headers={
                        "User-Agent": "NetAgent-Probe/1.0",
                        "Accept": "application/json",
                    },
                ) as initial_response:
                    initial_status = initial_response.status

                    if initial_status == 402:
                        # Step 3: Extract payment requirements
                        try:
                            payment_req = await initial_response.json()
                        except Exception:
                            latency_ms = int((time.perf_counter() - start_time) * 1000)
                            return ProbeResponse(
                                success=False,
                                latency_ms=latency_ms,
                                quality_bps=0,
                                tx_ref=tx_ref,
                                error="Could not parse 402 response body",
                                status_code=initial_status,
                            )

                        # Step 4: Construct EIP-3009 transferWithAuthorization
                        current_timestamp = int(time.time())
                        valid_after = current_timestamp - 60
                        valid_before = current_timestamp + 300
                        nonce = os.urandom(32).hex()

                        # Ensure addresses are checksummed
                        from_addr = Web3.to_checksum_address(self.address)
                        to_addr = Web3.to_checksum_address(service_wallet)

                        # Sign the EIP-712 typed data
                        typed_data = {
                            "types": EIP3009_TYPES,
                            "domain": EIP712_DOMAIN,
                            "primaryType": "TransferWithAuthorization",
                            "message": {
                                "from": from_addr,
                                "to": to_addr,
                                "value": str(price_wei),
                                "validAfter": str(valid_after),
                                "validBefore": str(valid_before),
                                "nonce": "0x" + nonce,
                            },
                        }

                        try:
                            signed = encode_typed_data(full_message=typed_data)
                            signed_msg = self.account.sign_message(signed)
                            signature = signed_msg.signature.hex()
                            if not signature.startswith("0x"):
                                signature = "0x" + signature
                        except Exception as e:
                            latency_ms = int((time.perf_counter() - start_time) * 1000)
                            return ProbeResponse(
                                success=False,
                                latency_ms=latency_ms,
                                quality_bps=0,
                                tx_ref=tx_ref,
                                error=f"EIP-3009 signing failed: {e}",
                                status_code=initial_status,
                            )

                        # Step 5: Encode payment as base64 JSON
                        payment_payload = {
                            "scheme": "gokite-aa",
                            "network": "kite-testnet",
                            "payload": {
                                "from": from_addr,
                                "to": to_addr,
                                "value": str(price_wei),
                                "validAfter": str(valid_after),
                                "validBefore": str(valid_before),
                                "nonce": "0x" + nonce,
                                "v": signed_msg.v,
                                "r": "0x" + signed_msg.r.hex() if isinstance(signed_msg.r, bytes) else hex(signed_msg.r),
                                "s": "0x" + signed_msg.s.hex() if isinstance(signed_msg.s, bytes) else hex(signed_msg.s),
                            },
                        }

                        payment_b64 = base64.b64encode(
                            json.dumps(payment_payload).encode()
                        ).decode()

                        # Step 6: Retry request with payment header
                        paid_timeout = aiohttp.ClientTimeout(total=15)
                        async with session.get(
                            endpoint,
                            timeout=paid_timeout,
                            headers={
                                "User-Agent": "NetAgent-Probe/1.0",
                                "Accept": "application/json",
                                "X-PAYMENT": payment_b64,
                            },
                        ) as paid_response:
                            paid_status = paid_response.status
                            latency_ms = int((time.perf_counter() - start_time) * 1000)

                            if paid_status == 200:
                                # Step 8: Success — assess quality
                                try:
                                    response_data = await paid_response.json()
                                except Exception:
                                    response_data = {}

                                quality_bps = self.assess_quality(response_data)
                                tx_ref_from_header = paid_response.headers.get(
                                    "X-TX-REF", tx_ref
                                )

                                return ProbeResponse(
                                    success=True,
                                    latency_ms=latency_ms,
                                    quality_bps=quality_bps,
                                    tx_ref=tx_ref_from_header,
                                    status_code=paid_status,
                                    response_data=response_data,
                                )

                            elif paid_status == 402:
                                # Step 9: Payment rejected
                                return ProbeResponse(
                                    success=False,
                                    latency_ms=latency_ms,
                                    quality_bps=0,
                                    tx_ref=tx_ref,
                                    error="Payment rejected by service",
                                    status_code=paid_status,
                                )

                            else:
                                # Non-402 non-200 (e.g., 500)
                                error_text = await paid_response.text()
                                return ProbeResponse(
                                    success=False,
                                    latency_ms=latency_ms,
                                    quality_bps=0,
                                    tx_ref=tx_ref,
                                    error=f"Service returned HTTP {paid_status}: {error_text[:200]}",
                                    status_code=paid_status,
                                )

                    elif initial_status == 200:
                        # Service didn't require payment — still assess quality
                        latency_ms = int((time.perf_counter() - start_time) * 1000)
                        try:
                            response_data = await initial_response.json()
                        except Exception:
                            response_data = {}

                        quality_bps = self.assess_quality(response_data)

                        return ProbeResponse(
                            success=True,
                            latency_ms=latency_ms,
                            quality_bps=quality_bps,
                            tx_ref=tx_ref,
                            status_code=initial_status,
                            response_data=response_data,
                        )

                    else:
                        # Non-402 non-200 initial response (e.g., 500)
                        latency_ms = int((time.perf_counter() - start_time) * 1000)
                        error_text = await initial_response.text()
                        return ProbeResponse(
                            success=False,
                            latency_ms=latency_ms,
                            quality_bps=0,
                            tx_ref=tx_ref,
                            error=f"Service returned HTTP {initial_status}: {error_text[:200]}",
                            status_code=initial_status,
                        )

        except aiohttp.ClientError as e:
            latency_ms = int((time.perf_counter() - start_time) * 1000)
            return ProbeResponse(
                success=False,
                latency_ms=latency_ms,
                quality_bps=0,
                tx_ref=tx_ref,
                error=f"HTTP client error: {e}",
            )

        except asyncio.TimeoutError:
            latency_ms = int((time.perf_counter() - start_time) * 1000)
            return ProbeResponse(
                success=False,
                latency_ms=latency_ms,
                quality_bps=0,
                tx_ref=tx_ref,
                error="Request timeout",
            )

    def assess_quality(self, data: dict) -> int:
        """Assess the quality of a service response on a 0-10000 basis point scale.

        Scoring rubric:
        - Response has expected fields (results or claims key): +4000
        - Non-empty results/claims list: +2000
        - All items have required subfields: +2000
        - processingMs < 3000: +2000 (3000-8000: +1000, >8000: +0)
        """
        quality = 0

        # Check for expected top-level fields
        has_results = "results" in data or "claims" in data
        if has_results:
            quality += 4000

        # Check non-empty results list
        items = data.get("results", data.get("claims", []))
        if isinstance(items, list) and len(items) > 0:
            quality += 2000

            # Check all items have required subfields
            if items and isinstance(items[0], dict):
                required_keys = {"title", "snippet", "source"} if "results" in data else {"claim", "verdict"}
                all_have_fields = all(
                    required_keys.issubset(item.keys()) for item in items if isinstance(item, dict)
                )
                if all_have_fields:
                    quality += 2000

        # Check processingMs
        processing_ms = data.get("processingMs", 0)
        if isinstance(processing_ms, (int, float)):
            if processing_ms < 3000:
                quality += 2000
            elif processing_ms < 8000:
                quality += 1000

        return min(quality, 10000)

    async def ping_health(self, endpoint: str) -> dict:
        """Ping a service's /health endpoint.

        Args:
            endpoint: Base URL of the service (e.g., http://localhost:3001)

        Returns:
            Health check response dict or error dict
        """
        url = endpoint.rstrip("/") + "/health"
        try:
            timeout = aiohttp.ClientTimeout(total=5)
            async with aiohttp.ClientSession() as session:
                async with session.get(url, timeout=timeout) as response:
                    if response.status == 200:
                        return await response.json()
                    return {"error": f"HTTP {response.status}", "status": "unhealthy"}
        except Exception as e:
            return {"error": str(e), "status": "unreachable"}

