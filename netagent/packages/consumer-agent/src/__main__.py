"""Entry point for running the consumer agent as `python -m src`."""

import argparse
import asyncio
import json
import sys

from rich.console import Console
from rich.table import Table
from rich.panel import Panel

from .orchestrator import ConsumerAgent


def main() -> None:
    """CLI entry point for the consumer agent."""
    parser = argparse.ArgumentParser(
        description="NetAgent Consumer Agent — autonomous multi-hop task execution"
    )
    parser.add_argument(
        "task",
        type=str,
        help="Task description (10-500 characters)",
    )
    parser.add_argument(
        "--budget",
        type=float,
        default=0.10,
        help="Budget in USDC (default: 0.10)",
    )
    parser.add_argument(
        "--output-json",
        action="store_true",
        help="Output raw JSON instead of Rich table",
    )
    args = parser.parse_args()

    # Validate task length
    if len(args.task) < 10:
        print(f"Error: Task must be at least 10 characters (got {len(args.task)})")
        sys.exit(1)
    if len(args.task) > 500:
        print(f"Error: Task must be at most 500 characters (got {len(args.task)})")
        sys.exit(1)

    # Validate budget
    if args.budget < 0.005 or args.budget > 1.0:
        print("Error: Budget must be between 0.005 and 1.0 USDC")
        sys.exit(1)

    # Convert budget to wei
    budget_wei = int(args.budget * 1e18)

    # Create session ID
    import time
    session_id = f"cli-{int(time.time())}"

    # Run the agent
    result = asyncio.run(
        ConsumerAgent(budget_wei=budget_wei, session_id=session_id).execute_task(
            args.task
        )
    )

    if args.output_json:
        # Output raw JSON
        print(json.dumps(result.__dict__, default=str, indent=2))
    else:
        # Rich table output
        console = Console()

        # Header
        console.print(
            Panel(
                f"[bold cyan]NetAgent Consumer Agent[/bold cyan]\n"
                f"Task: {args.task}\n"
                f"Budget: {args.budget} USDC ({budget_wei} wei)\n"
                f"Session: {session_id}",
                border_style="cyan",
            )
        )

        # Economic trace table
        table = Table(
            title="Economic Trace",
            show_header=True,
            header_style="bold white on #1E1E28",
            border_style="#22D3EE",
        )
        table.add_column("Step", style="dim", width=6)
        table.add_column("Action", width=20)
        table.add_column("Service", width=14)
        table.add_column("Spent (KXUSD)", width=14)
        table.add_column("Tx Ref", style="dim", width=20)
        table.add_column("Latency", width=10)

        for step in result.economic_trace:
            spent_usdc = step.amount_spent_wei / 1e18
            table.add_row(
                str(step.step_num),
                step.action,
                step.service_name,
                f"{spent_usdc:.6f}",
                (step.tx_ref or "")[:18],
                f"{step.latency_ms}ms",
            )

        console.print(table)

        # Summary
        console.print(
            Panel(
                f"[bold]Result:[/bold] {'✓ SUCCESS' if result.success else '✗ FAILED'}\n"
                f"Total spent: {result.total_spent_usdc:.6f} USDC\n"
                f"Services used: {', '.join(result.services_used)}\n"
                f"Steps: {len(result.economic_trace)}",
                border_style="green" if result.success else "red",
            )
        )

        # Report
        if result.report:
            console.print(Panel(result.report, title="Report", border_style="cyan"))


if __name__ == "__main__":
    main()
