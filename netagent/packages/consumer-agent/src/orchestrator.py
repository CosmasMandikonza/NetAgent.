"""Orchestrator for the NetAgent Consumer Agent.

Implements a multi-hop reasoning pipeline:
  Step 0: Query Registry for recommended services
  Step 1: Data gathering via top-ranked service
  Step 2: Verification via second-ranked service
  Step 3: Report synthesis (Claude or template)
"""

from __future__ import annotations

import os
import time
import json
from dataclasses import dataclass, field
from typing import Optional

from .x402_client import X402Client

# ─── Types ──────────────────────────────────────────────────────────────────


@dataclass
class AgentStep:
    """Record of a single step in the agent's execution pipeline."""

    step_num: int
    action: str
    service_name: str
    service_address: str
    amount_spent_wei: int
    tx_ref: str
    input_summary: str
    output_summary: str
    latency_ms: int
    timestamp: float = field(default_factory=time.time)


@dataclass
class AgentResult:
    """Final result from the consumer agent's task execution."""

    success: bool
    task: str
    report: str
    economic_trace: list[AgentStep]
    total_spent_wei: int
    total_spent_usdc: float
    services_used: list[str]
    kite_tx_hashes: list[str]
    session_id: str
    completed_at: str
    error: Optional[str] = None
    anthropic_used: Optional[bool] = None


# ─── Constants ──────────────────────────────────────────────────────────────

REGISTRY_URL = os.environ.get("REGISTRY_URL", "http://localhost:3003")
DATA_EXTRACT_URL = os.environ.get("DATA_EXTRACT_URL", "http://localhost:3001")
FACT_CHECK_URL = os.environ.get("FACT_CHECK_URL", "http://localhost:3002")

# ─── Consumer Agent ─────────────────────────────────────────────────────────


class ConsumerAgent:
    """Autonomous consumer agent that executes multi-hop tasks via the NetAgent network.

    Given a task and a budget, it:
    1. Queries the Registry for recommended services
    2. Calls services in a pipeline (data extraction → fact checking)
    3. Synthesizes a final report
    4. Tracks all spending for a complete economic trace
    """

    def __init__(self, budget_wei: int, session_id: str) -> None:
        self.budget_wei = budget_wei
        self.budget_remaining = budget_wei
        self.session_id = session_id
        self.steps_taken: list[AgentStep] = []
        self.total_spent = 0
        self.services_used: list[str] = []
        self.kite_tx_hashes: list[str] = []

        # Initialize x402 client
        private_key = os.environ.get("CONSUMER_PRIVATE_KEY", "")
        if not private_key:
            raise ValueError("CONSUMER_PRIVATE_KEY environment variable is required")
        self.x402 = X402Client(private_key=private_key)

    def _log_step(
        self,
        step_num: int,
        action: str,
        service_name: str,
        service_address: str,
        amount_spent_wei: int,
        tx_ref: str,
        input_summary: str,
        output_summary: str,
        latency_ms: int,
    ) -> None:
        """Record an agent step and update budget."""
        step = AgentStep(
            step_num=step_num,
            action=action,
            service_name=service_name,
            service_address=service_address,
            amount_spent_wei=amount_spent_wei,
            tx_ref=tx_ref,
            input_summary=input_summary[:200],
            output_summary=output_summary[:200],
            latency_ms=latency_ms,
        )
        self.steps_taken.append(step)
        self.total_spent += amount_spent_wei
        self.budget_remaining -= amount_spent_wei
        if service_name not in self.services_used:
            self.services_used.append(service_name)

    def _can_afford(self, price_wei: int) -> bool:
        """Check if the remaining budget can cover a service call."""
        return self.budget_remaining >= price_wei

    async def execute_task(self, task: str) -> AgentResult:
        """Execute the full multi-hop task pipeline.

        Steps:
        0. Query Registry for recommended services
        1. Data gathering via top-ranked service
        2. Verification via second-ranked service
        3. Report synthesis

        Returns AgentResult with full economic trace.
        """
        step1_data: Optional[dict] = None
        step2_data: Optional[dict] = None
        recommendations: list[dict] = []
        error: Optional[str] = None

        # ─── STEP 0: Query Registry ─────────────────────────────────────

        try:
            registry_result = await self._step0_query_registry(task)
            recommendations = registry_result.get("recommended", [])
        except Exception as e:
            return AgentResult(
                success=False,
                task=task,
                report="",
                economic_trace=self.steps_taken,
                total_spent_wei=self.total_spent,
                total_spent_usdc=self.total_spent / 1e18,
                services_used=self.services_used,
                kite_tx_hashes=self.kite_tx_hashes,
                session_id=self.session_id,
                completed_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                error=f"Registry query failed: {e}",
            )

        if not recommendations:
            return AgentResult(
                success=False,
                task=task,
                report="",
                economic_trace=self.steps_taken,
                total_spent_wei=self.total_spent,
                total_spent_usdc=self.total_spent / 1e18,
                services_used=self.services_used,
                kite_tx_hashes=self.kite_tx_hashes,
                session_id=self.session_id,
                completed_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                error="No healthy services available on NetAgent network",
            )

        # ─── STEP 1: Data Gathering ─────────────────────────────────────

        # Find the best extraction service
        extract_service = self._find_service_by_name(recommendations, ["DataExtract", "extract", "search"])
        if extract_service:
            try:
                step1_data = await self._step1_data_gathering(task, extract_service)
            except Exception as e:
                # Step 1 failed — note it but continue
                self._log_step(
                    step_num=1,
                    action="data_gathering",
                    service_name=extract_service.get("service", {}).get("name", "unknown"),
                    service_address=extract_service.get("service", {}).get("address", "0x0"),
                    amount_spent_wei=0,
                    tx_ref="failed",
                    input_summary=task[:100],
                    output_summary=f"FAILED: {e}",
                    latency_ms=0,
                )
        else:
            # No extraction service — try generic query
            if recommendations:
                try:
                    step1_data = await self._step1_data_gathering(task, recommendations[0])
                except Exception as e:
                    pass

        # ─── STEP 2: Verification ───────────────────────────────────────

        verify_service = self._find_service_by_name(recommendations, ["FactCheck", "fact", "verify", "check"])
        if verify_service and step1_data:
            try:
                step2_data = await self._step2_verification(step1_data, verify_service)
            except Exception as e:
                # Verification failed — note it but continue to report
                self._log_step(
                    step_num=2,
                    action="verification",
                    service_name=verify_service.get("service", {}).get("name", "unknown"),
                    service_address=verify_service.get("service", {}).get("address", "0x0"),
                    amount_spent_wei=0,
                    tx_ref="failed",
                    input_summary="verification attempt",
                    output_summary=f"SKIPPED: {e}",
                    latency_ms=0,
                )
        elif not verify_service:
            # No verification service available — note in report
            pass

        # ─── STEP 3: Report Synthesis ───────────────────────────────────

        report = self._step3_synthesize_report(task, step1_data, step2_data)

        # ─── Build Final Result ─────────────────────────────────────────

        success = step1_data is not None
        if not success and error is None:
            error = "Data gathering step failed — no results obtained"

        return AgentResult(
            success=success,
            task=task,
            report=report,
            economic_trace=self.steps_taken,
            total_spent_wei=self.total_spent,
            total_spent_usdc=self.total_spent / 1e18,
            services_used=self.services_used,
            kite_tx_hashes=self.kite_tx_hashes,
            session_id=self.session_id,
            completed_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            error=error,
            anthropic_used=self._anthropic_was_used,
        )

    # ─── Private: Step implementations ──────────────────────────────────────

    _anthropic_was_used: bool = False

    async def _step0_query_registry(self, task: str) -> dict:
        """Step 0: Query the Registry API for recommended services.

        Uses x402 payment to call POST /api/recommend.
        """
        recommend_price = int(os.environ.get("REGISTRY_RECOMMEND_PRICE", "1000000000000000"))
        registry_wallet = os.environ.get("REGISTRY_WALLET", "0x0000000000000000000000000000000000000000")

        if not self._can_afford(recommend_price):
            raise ValueError(f"Insufficient budget for registry query: need {recommend_price}, have {self.budget_remaining}")

        result = await self.x402.call_service(
            endpoint=f"{REGISTRY_URL}/api/recommend",
            method="POST",
            json_body={
                "task": task,
                "budget": str(self.budget_remaining),
            },
            price_wei=recommend_price,
            service_wallet=registry_wallet,
        )

        self.kite_tx_hashes.append(result.tx_ref)

        self._log_step(
            step_num=0,
            action="query_registry",
            service_name="RegistryAPI",
            service_address=registry_wallet,
            amount_spent_wei=recommend_price if result.success else 0,
            tx_ref=result.tx_ref,
            input_summary=f"task: {task[:80]}",
            output_summary=f"Got {len(result.data.get('recommended', [])) if result.data else 0} recommendations" if result.success else f"FAILED: {result.error}",
            latency_ms=result.latency_ms,
        )

        if not result.success:
            raise RuntimeError(f"Registry query failed: {result.error}")

        return result.data or {}

    async def _step1_data_gathering(self, task: str, service_info: dict) -> dict:
        """Step 1: Call the top-ranked extraction service with the task as query."""
        service = service_info.get("service", {})
        service_name = service.get("name", "DataExtract")
        service_endpoint = service.get("endpoint", DATA_EXTRACT_URL)
        service_address = service.get("address", "0x0")
        service_wallet = service.get("wallet", "0x0")

        # Determine price from the recommendation or default
        price_wei = int(service_info.get("estimatedCost", os.environ.get("DATA_EXTRACT_PRICE", "10000000000000000")))

        if not self._can_afford(price_wei):
            raise ValueError(f"Insufficient budget for {service_name}: need {price_wei}, have {self.budget_remaining}")

        result = await self.x402.call_service(
            endpoint=f"{service_endpoint}/api/extract",
            method="GET",
            params={"q": task, "maxResults": "5"},
            price_wei=price_wei,
            service_wallet=service_wallet,
        )

        self.kite_tx_hashes.append(result.tx_ref)

        output_summary = "No data"
        if result.success and result.data:
            items = result.data.get("results", [])
            output_summary = f"Got {len(items)} results" + (f", top: {items[0].get('title', 'N/A')[:50]}" if items else "")

        self._log_step(
            step_num=1,
            action="data_gathering",
            service_name=service_name,
            service_address=service_address,
            amount_spent_wei=price_wei if result.success else 0,
            tx_ref=result.tx_ref,
            input_summary=f"query: {task[:80]}",
            output_summary=output_summary if result.success else f"FAILED: {result.error}",
            latency_ms=result.latency_ms,
        )

        if not result.success:
            raise RuntimeError(f"Data gathering failed: {result.error}")

        return result.data or {}

    async def _step2_verification(self, step1_data: dict, service_info: dict) -> dict:
        """Step 2: Extract key claims from Step 1 and verify them."""
        service = service_info.get("service", {})
        service_name = service.get("name", "FactCheck")
        service_endpoint = service.get("endpoint", FACT_CHECK_URL)
        service_address = service.get("address", "0x0")
        service_wallet = service.get("wallet", "0x0")

        price_wei = int(service_info.get("estimatedCost", os.environ.get("FACT_CHECK_PRICE", "5000000000000000")))

        if not self._can_afford(price_wei):
            # Skip verification — budget exhausted
            self._log_step(
                step_num=2,
                action="verification",
                service_name=service_name,
                service_address=service_address,
                amount_spent_wei=0,
                tx_ref="skipped-budget",
                input_summary="budget exhausted",
                output_summary="SKIPPED: insufficient budget",
                latency_ms=0,
            )
            return {}

        # Extract claims from Step 1 results
        claims = self._extract_claims(step1_data)
        if not claims:
            self._log_step(
                step_num=2,
                action="verification",
                service_name=service_name,
                service_address=service_address,
                amount_spent_wei=0,
                tx_ref="skipped-no-claims",
                input_summary="no claims to verify",
                output_summary="SKIPPED: no claims extracted",
                latency_ms=0,
            )
            return {}

        result = await self.x402.call_service(
            endpoint=f"{service_endpoint}/api/verify",
            method="POST",
            json_body={"claims": claims[:3]},  # Max 3 claims
            price_wei=price_wei,
            service_wallet=service_wallet,
        )

        self.kite_tx_hashes.append(result.tx_ref)

        output_summary = "Verification result"
        if result.success and result.data:
            verified_claims = result.data.get("claims", [])
            supported = sum(1 for c in verified_claims if c.get("verdict") == "SUPPORTED")
            output_summary = f"{supported}/{len(verified_claims)} claims supported"

        self._log_step(
            step_num=2,
            action="verification",
            service_name=service_name,
            service_address=service_address,
            amount_spent_wei=price_wei if result.success else 0,
            tx_ref=result.tx_ref,
            input_summary=f"claims: {'; '.join(c[:40] for c in claims[:3])}",
            output_summary=output_summary if result.success else f"FAILED: {result.error}",
            latency_ms=result.latency_ms,
        )

        if not result.success:
            raise RuntimeError(f"Verification failed: {result.error}")

        return result.data or {}

    def _step3_synthesize_report(
        self,
        task: str,
        step1_data: Optional[dict],
        step2_data: Optional[dict],
    ) -> str:
        """Step 3: Synthesize a final report from gathered data and verification.

        Uses Claude if ANTHROPIC_API_KEY is set, otherwise falls back to template.
        """
        anthropic_key = os.environ.get("ANTHROPIC_API_KEY", "")

        # Try Claude synthesis first
        if anthropic_key:
            try:
                report = self._claude_synthesize(task, step1_data, step2_data)
                self._anthropic_was_used = True
                return report
            except Exception as e:
                print(f"[WARN] Claude synthesis failed, falling back to template: {e}")
                self._anthropic_was_used = False

        # Template-based synthesis
        return self._template_synthesize(task, step1_data, step2_data)

    def _claude_synthesize(
        self,
        task: str,
        step1_data: Optional[dict],
        step2_data: Optional[dict],
    ) -> str:
        """Use Claude haiku to synthesize a research report."""
        import anthropic

        client = anthropic.Anthropic(api_key=os.environ["ANTHROPIC_API_KEY"])

        # Serialize data for prompt
        data_str = json.dumps(step1_data, default=str)[:2000] if step1_data else "No data gathered"
        verify_str = json.dumps(step2_data, default=str)[:1000] if step2_data else "No verification performed"

        prompt = (
            f"You are a research analyst. Given this data: {data_str}. "
            f"And these fact-checks: {verify_str}. "
            f"Write a 3-paragraph structured report answering: {task}. "
            f"Format: [Summary paragraph][Key findings with confidence levels]"
            f"[Conclusion]. Max 400 words."
        )

        response = client.messages.create(
            model="claude-haiku-4-5-20251001",
            max_tokens=500,
            messages=[{"role": "user", "content": prompt}],
        )

        text = response.content[0].text if response.content else ""
        return text.strip()

    def _template_synthesize(
        self,
        task: str,
        step1_data: Optional[dict],
        step2_data: Optional[dict],
    ) -> str:
        """Synthesize a report using a template when Claude is unavailable."""
        # Extract key information
        results = []
        if step1_data and "results" in step1_data:
            results = step1_data["results"]
        elif step1_data and "data" in step1_data and "results" in step1_data.get("data", {}):
            results = step1_data["data"]["results"]

        num_sources = len(results)
        top_findings = []
        for r in results[:3]:
            title = r.get("title", "Untitled")
            snippet = r.get("snippet", "")[:80]
            top_findings.append(f"- {title}: {snippet}")

        # Verification stats
        supported_count = 0
        total_claims = 0
        avg_confidence = 0.0
        if step2_data and "claims" in step2_data:
            claims = step2_data["claims"]
            total_claims = len(claims)
            supported_count = sum(1 for c in claims if c.get("verdict") == "SUPPORTED")
            if total_claims > 0:
                avg_confidence = sum(c.get("confidence", 0) for c in claims) / total_claims * 100

        # Build report
        parts = []
        parts.append(f"RESEARCH REPORT: {task}\n")
        parts.append(f"Data Gathering: {num_sources} sources found.")

        if top_findings:
            parts.append("\nTop Findings:")
            parts.extend(top_findings)

        if total_claims > 0:
            parts.append(
                f"\nVerification: {supported_count}/{total_claims} claims supported. "
                f"Confidence: {avg_confidence:.0f}%"
            )
        else:
            parts.append("\nVerification: Not performed (no verification service available or budget exhausted)")

        parts.append(
            f"\nEconomic Summary: {len(self.steps_taken)} steps executed, "
            f"{self.total_spent / 1e18:.6f} KXUSD spent across {len(self.services_used)} services."
        )

        return "\n".join(parts)

    # ─── Helpers ─────────────────────────────────────────────────────────────

    def _find_service_by_name(
        self, recommendations: list[dict], name_patterns: list[str]
    ) -> Optional[dict]:
        """Find a recommended service matching any of the given name patterns."""
        for rec in recommendations:
            service = rec.get("service", {})
            name = service.get("name", "").lower()
            for pattern in name_patterns:
                if pattern.lower() in name:
                    return rec
        return None

    def _extract_claims(self, step1_data: dict) -> list[str]:
        """Extract verifiable claims from Step 1 data.

        Creates simple claims from the result snippets.
        """
        claims: list[str] = []

        results = step1_data.get("results", [])
        for r in results[:3]:
            snippet = r.get("snippet", "")
            title = r.get("title", "")
            if snippet:
                # Create a claim from the snippet
                claim = f"{title}: {snippet[:250]}" if title else snippet[:250]
                claims.append(claim)

        return claims
