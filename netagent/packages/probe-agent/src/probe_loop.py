"""Main probe loop for the NetAgent Probe Agent.

Runs indefinitely, probing registered services on a configurable interval,
recording results to the on-chain reputation contract, and displaying a
Rich-powered terminal dashboard.
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
import time
import traceback
from dataclasses import dataclass, field, asdict
from datetime import datetime
from pathlib import Path
from typing import Optional

from rich.console import Console
from rich.live import Live
from rich.table import Table
from rich.panel import Panel
from rich.text import Text

from .config import Config, ServiceConfig
from .x402_client import X402Client
from .contract_writer import ContractWriter, ContractWriteError

# ─── ProbeLog ───────────────────────────────────────────────────────────────


@dataclass
class ProbeLog:
    """Record of a single probe attempt."""

    service_name: str
    service_address: str
    success: bool
    latency_ms: int
    quality_bps: int
    tx_ref: str
    contract_tx: Optional[str] = None
    timestamp: float = field(default_factory=time.time)
    error: Optional[str] = None


# ─── Local JSON Backup ──────────────────────────────────────────────────────

PROBE_LOG_PATH = Path(__file__).parent.parent / "probe_log.jsonl"


def write_local_backup(log: ProbeLog) -> None:
    """Append probe log to local JSONL file as backup when contract write fails."""
    try:
        with open(PROBE_LOG_PATH, "a") as f:
            f.write(json.dumps(asdict(log), default=str) + "\n")
    except Exception as e:
        print(f"[ERROR] Failed to write local backup: {e}")


# ─── Probe Cycle ────────────────────────────────────────────────────────────


async def run_probe_cycle(
    config: Config,
    x402: X402Client,
    writer: ContractWriter,
    results_queue: asyncio.Queue[ProbeLog],
) -> list[ProbeLog]:
    """Execute one full probe cycle across all configured services.

    Probes run concurrently (limited by max_concurrent_probes semaphore).
    Results are put on the results_queue and also returned as a list.
    """
    semaphore = asyncio.Semaphore(config.max_concurrent_probes)
    cycle_logs: list[ProbeLog] = []

    async def probe_one(service: ServiceConfig) -> ProbeLog:
        async with semaphore:
            # Probe the service endpoint
            endpoint = service.endpoint.rstrip("/") + "/api/extract?q=test+probe+netagent"
            result = await x402.probe_service(
                endpoint=endpoint,
                payload={"probe": True},
                price_wei=service.price_wei,
                service_wallet=service.wallet,
            )

            quality_bps = result.quality_bps if result.success else 0
            tx_ref = result.tx_ref or f"probe-{int(time.time())}-{service.address[-6:]}"

            # Write to contract
            contract_tx: Optional[str] = None
            try:
                contract_tx = await writer.record_probe(
                    service_address=service.address,
                    success=result.success,
                    latency_ms=result.latency_ms,
                    quality_bps=quality_bps,
                    tx_ref=tx_ref,
                )
            except ContractWriteError as e:
                # Log warning, don't crash — write to local backup instead
                print(f"[WARN] Contract write failed for {service.name}: {e}")
                log = ProbeLog(
                    service_name=service.name,
                    service_address=service.address,
                    success=result.success,
                    latency_ms=result.latency_ms,
                    quality_bps=quality_bps,
                    tx_ref=tx_ref,
                    error=f"ContractWriteError: {e}",
                )
                write_local_backup(log)
                return log

            log = ProbeLog(
                service_name=service.name,
                service_address=service.address,
                success=result.success,
                latency_ms=result.latency_ms,
                quality_bps=quality_bps,
                tx_ref=tx_ref,
                contract_tx=contract_tx,
                error=result.error,
            )
            return log

    # Run all probes concurrently with semaphore limiting
    tasks = [probe_one(svc) for svc in config.services]
    results = await asyncio.gather(*tasks, return_exceptions=True)

    for result in results:
        if isinstance(result, Exception):
            # Unexpected error — create a failed log entry
            log = ProbeLog(
                service_name="unknown",
                service_address="0x0",
                success=False,
                latency_ms=0,
                quality_bps=0,
                tx_ref=f"error-{int(time.time())}",
                error=f"Unexpected: {result}",
            )
            cycle_logs.append(log)
            write_local_backup(log)
        else:
            cycle_logs.append(result)
            await results_queue.put(result)

    return cycle_logs


# ─── Rich Terminal Display ──────────────────────────────────────────────────


def build_display(
    probe_logs: list[ProbeLog],
    next_probe_in: int,
    total_probes: int,
    num_services: int,
) -> Panel:
    """Build the Rich display panel showing probe status and feed."""
    # Header
    header = Text(
        "NetAgent Probe Agent v1.0 — Connected to Kite Testnet",
        style="bold cyan",
    )

    # Probe feed table
    table = Table(
        show_header=True,
        header_style="bold white on #1E1E28",
        row_styles=["none", "dim"],
        border_style="#22D3EE",
        show_lines=False,
        pad_edge=False,
        expand=True,
    )
    table.add_column("Time", style="dim", width=10)
    table.add_column("Service", style="white", width=14)
    table.add_column("Status", width=10)
    table.add_column("Latency", style="white", width=10)
    table.add_column("Tx", style="dim", width=18)

    # Show last 20 entries, newest at top
    display_logs = list(reversed(probe_logs[-20:]))
    for log in display_logs:
        ts = datetime.fromtimestamp(log.timestamp).strftime("%H:%M:%S")

        if log.success:
            status = Text("✓ PASS", style="bold green")
        else:
            status = Text("✗ FAIL", style="bold red")

        latency_str = f"{log.latency_ms}ms"
        tx_str = (log.contract_tx or log.tx_ref or "")[:16] + "…"

        table.add_row(ts, log.service_name, status, latency_str, tx_str)

    # Status line
    status_line = Text(
        f"Next probe in {next_probe_in}s | {num_services} services monitored | "
        f"{total_probes} probes this session",
        style="bright_black",
    )

    return Panel(
        Text() + header + Text("\n\n") + table.renderable + Text("\n") + status_line,
        border_style="#22D3EE",
        padding=(1, 2),
        title="[bold]Probe Feed[/bold]",
        title_align="left",
    )


# ─── Main ───────────────────────────────────────────────────────────────────


async def main() -> None:
    """Main entry point for the probe agent.

    Loads config, initializes clients, and runs the probe loop indefinitely
    with a Rich-powered terminal display.
    """
    console = Console()

    # Step 1: Load configuration
    try:
        config = Config.from_env()
    except ValueError as e:
        console.print(f"[bold red]CONFIG ERROR:[/bold red] {e}")
        sys.exit(1)

    # Step 2: Initialize clients
    try:
        x402 = X402Client(
            private_key=config.probe_private_key,
            kite_rpc=config.kite_rpc_url,
        )
    except Exception as e:
        console.print(f"[bold red]X402 CLIENT ERROR:[/bold red] {e}")
        sys.exit(1)

    try:
        writer = ContractWriter(
            rpc_url=config.kite_rpc_url,
            private_key=config.probe_private_key,
            contract_address=config.reputation_contract_address,
        )
    except Exception as e:
        console.print(f"[bold red]CONTRACT WRITER ERROR:[/bold red] {e}")
        sys.exit(1)

    console.print(
        f"[bold cyan]NetAgent Probe Agent v1.0[/bold cyan]\n"
        f"  Probe address:  {x402.address}\n"
        f"  Contract:       {config.reputation_contract_address}\n"
        f"  Services:       {len(config.services)}\n"
        f"  Interval:       {config.probe_interval_seconds}s\n"
        f"  Concurrency:    {config.max_concurrent_probes}\n"
    )

    # Step 3: State
    results_queue: asyncio.Queue[ProbeLog] = asyncio.Queue()
    probe_logs: list[ProbeLog] = []
    total_probes = 0
    next_probe_in = 0

    # Step 4: Run with Rich live display
    with Live(console=console, refresh_per_second=1, vertical_overflow="visible") as live:
        try:
            while True:
                # a. Update status to "PROBING..."
                live.update(
                    build_display(
                        probe_logs,
                        next_probe_in=0,
                        total_probes=total_probes,
                        num_services=len(config.services),
                    )
                )

                # b. Run probe cycle
                try:
                    cycle_logs = await run_probe_cycle(
                        config, x402, writer, results_queue
                    )
                    probe_logs.extend(cycle_logs)
                    total_probes += len(cycle_logs)

                except Exception as e:
                    console.print(f"[bold red]PROBE CYCLE ERROR:[/bold red] {e}")
                    traceback.print_exc()

                    # Sleep 30s and retry on unhandled exceptions
                    next_probe_in = 30
                    for i in range(30, 0, -1):
                        live.update(
                            build_display(
                                probe_logs,
                                next_probe_in=i,
                                total_probes=total_probes,
                                num_services=len(config.services),
                            )
                        )
                        await asyncio.sleep(1)
                    continue

                # c. Update display with results
                live.update(
                    build_display(
                        probe_logs,
                        next_probe_in=0,
                        total_probes=total_probes,
                        num_services=len(config.services),
                    )
                )

                # d. Sleep until next probe
                for remaining in range(config.probe_interval_seconds, 0, -1):
                    next_probe_in = remaining
                    live.update(
                        build_display(
                            probe_logs,
                            next_probe_in=remaining,
                            total_probes=total_probes,
                            num_services=len(config.services),
                        )
                    )
                    await asyncio.sleep(1)

        except KeyboardInterrupt:
            # Graceful shutdown — print summary
            console.print("\n[bold yellow]Shutting down...[/bold yellow]")
            success_count = sum(1 for log in probe_logs if log.success)
            fail_count = sum(1 for log in probe_logs if not log.success)
            console.print(
                f"\n[bold]Session Summary:[/bold]\n"
                f"  Total probes:  {total_probes}\n"
                f"  Successful:    {success_count}\n"
                f"  Failed:        {fail_count}\n"
                f"  Services:      {len(config.services)}\n"
            )
            sys.exit(0)
