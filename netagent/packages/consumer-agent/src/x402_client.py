"""x402 payment client for the NetAgent Consumer Agent.

Implements the EIP-3009 signing flow to call paid services:
1. Initial request → 402 response with payment requirements
2. Sign EIP-712 typed data for transferWithAuthorization
3. Retry with X-PAYMENT header → 200 response with data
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

# ─── Service Response ───────────────────────────────────────────────────────


@dataclass
class ServiceResponse:
    """Result of calling a paid service via x402."""

    success: bool
    data: Optional[dict] = None
    tx_ref: str = ""
    latency_ms: int = 0
    error: Optional[str] = None


# ─── X402 Client ────────────────────────────────────────────────────────────


class X402Client:
    """Async client implementing the x402 payment protocol for calling paid services."""

    def __init__(self, private_key: str) -> None:
        self.account = Account.from_key(private_key)
        self.address = self.account.address

    async def call_service(
        self,
        endpoint: str,
        method: str = "GET",
        params: Optional[dict] = None,
        json_body: Optional[dict] = None,
        price_wei: int = 0,
        service_wallet: str = "",
    ) -> ServiceResponse:
        """Call a paid service using the x402 payment flow.

        Args:
            endpoint: Full URL to call
            method: HTTP method (GET or POST)
            params: Query parameters for GET requests
            json_body: Request body for POST requests
            price_wei: Expected price in wei
            service_wallet: Recipient wallet for the payment

        Returns:
            ServiceResponse with success status, data, and payment reference
        """
        start_time = time.perf_counter()
        tx_ref = f"consume-{int(time.time())}-{self.address[-6:]}"

        try:
            async with aiohttp.ClientSession() as session:
                # Step 1: Initial request (expect 402 for paid endpoints)
                timeout = aiohttp.ClientTimeout(total=10)
                kwargs: dict[str, Any] = {
                    "timeout": timeout,
                    "headers": {
                        "User-Agent": "NetAgent-Consumer/1.0",
                        "Accept": "application/json",
                    },
                }

                if method.upper() == "GET":
                    if params:
                        kwargs["params"] = params
                    make_request = lambda: session.get(endpoint, **kwargs)
                else:
                    if json_body:
                        kwargs["json"] = json_body
                        kwargs["headers"]["Content-Type"] = "application/json"
                    make_request = lambda: session.post(endpoint, **kwargs)

                async with make_request() as initial_response:
                    initial_status = initial_response.status

                    if initial_status == 200:
                        # Free endpoint — no payment needed
                        latency_ms = int((time.perf_counter() - start_time) * 1000)
                        try:
                            data = await initial_response.json()
                        except Exception:
                            data = {}
                        return ServiceResponse(
                            success=True,
                            data=data,
                            tx_ref=tx_ref,
                            latency_ms=latency_ms,
                        )

                    if initial_status != 402:
                        # Unexpected status code
                        latency_ms = int((time.perf_counter() - start_time) * 1000)
                        error_text = await initial_response.text()
                        return ServiceResponse(
                            success=False,
                            latency_ms=latency_ms,
                            error=f"HTTP {initial_status}: {error_text[:200]}",
                        )

                    # Step 2: Parse 402 payment requirements
                    try:
                        payment_req = await initial_response.json()
                    except Exception:
                        latency_ms = int((time.perf_counter() - start_time) * 1000)
                        return ServiceResponse(
                            success=False,
                            latency_ms=latency_ms,
                            error="Could not parse 402 response",
                        )

                # Step 3: Sign EIP-3009 transferWithAuthorization
                current_timestamp = int(time.time())
                valid_after = current_timestamp - 60
                valid_before = current_timestamp + 300
                nonce = os.urandom(32).hex()

                from_addr = Web3.to_checksum_address(self.address)
                to_addr = Web3.to_checksum_address(service_wallet)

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
                    return ServiceResponse(
                        success=False,
                        latency_ms=latency_ms,
                        tx_ref=tx_ref,
                        error=f"EIP-3009 signing failed: {e}",
                    )

                # Step 4: Build payment payload and encode as base64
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

                # Step 5: Retry request with payment header
                paid_kwargs: dict[str, Any] = {
                    "timeout": aiohttp.ClientTimeout(total=15),
                    "headers": {
                        "User-Agent": "NetAgent-Consumer/1.0",
                        "Accept": "application/json",
                        "X-PAYMENT": payment_b64,
                    },
                }

                if method.upper() == "GET":
                    if params:
                        paid_kwargs["params"] = params
                    make_paid_request = lambda: session.get(endpoint, **paid_kwargs)
                else:
                    if json_body:
                        paid_kwargs["json"] = json_body
                        paid_kwargs["headers"]["Content-Type"] = "application/json"
                    make_paid_request = lambda: session.post(endpoint, **paid_kwargs)

                async with make_paid_request() as paid_response:
                    paid_status = paid_response.status
                    latency_ms = int((time.perf_counter() - start_time) * 1000)

                    if paid_status == 200:
                        try:
                            data = await paid_response.json()
                        except Exception:
                            data = {}

                        tx_ref_from_header = paid_response.headers.get(
                            "X-TX-REF", tx_ref
                        )

                        return ServiceResponse(
                            success=True,
                            data=data,
                            tx_ref=tx_ref_from_header,
                            latency_ms=latency_ms,
                        )

                    elif paid_status == 402:
                        return ServiceResponse(
                            success=False,
                            latency_ms=latency_ms,
                            tx_ref=tx_ref,
                            error="Payment rejected by service",
                        )

                    else:
                        error_text = await paid_response.text()
                        return ServiceResponse(
                            success=False,
                            latency_ms=latency_ms,
                            tx_ref=tx_ref,
                            error=f"Service returned HTTP {paid_status}: {error_text[:200]}",
                        )

        except aiohttp.ClientError as e:
            latency_ms = int((time.perf_counter() - start_time) * 1000)
            return ServiceResponse(
                success=False,
                latency_ms=latency_ms,
                tx_ref=tx_ref,
                error=f"HTTP client error: {e}",
            )

        except asyncio.TimeoutError:
            latency_ms = int((time.perf_counter() - start_time) * 1000)
            return ServiceResponse(
                success=False,
                latency_ms=latency_ms,
                tx_ref=tx_ref,
                error="Request timeout",
            )

