"""FastAPI application for the NetAgent Consumer Agent.

Provides HTTP endpoints to submit tasks and track execution status.
"""

from __future__ import annotations

import asyncio
import os
import time
from typing import Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from dotenv import load_dotenv

from .orchestrator import ConsumerAgent, AgentResult

# ─── Load Environment ───────────────────────────────────────────────────────

load_dotenv()

# ─── Startup Validation ─────────────────────────────────────────────────────

REQUIRED_ENV_VARS = ["CONSUMER_PRIVATE_KEY"]
missing = [v for v in REQUIRED_ENV_VARS if not os.environ.get(v)]
if missing:
    print(f"FATAL: Missing required environment variables: {', '.join(missing)}")
    # Don't exit — let FastAPI start, but log the error

# ─── FastAPI App ────────────────────────────────────────────────────────────

app = FastAPI(
    title="NetAgent Consumer Agent",
    version="1.0.0",
    description="Autonomous consumer agent for multi-hop task execution on the NetAgent network",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─── Job Tracking ───────────────────────────────────────────────────────────

running_jobs: dict[str, dict] = {}


# ─── Request/Response Models ────────────────────────────────────────────────


class RunRequest(BaseModel):
    """Request body for POST /api/run."""

    task: str = Field(
        ...,
        min_length=10,
        max_length=500,
        description="Task description (10-500 characters)",
    )
    budget_usdc: float = Field(
        ...,
        ge=0.005,
        le=1.0,
        description="Budget in USDC (0.005-1.0)",
    )


class RunResponse(BaseModel):
    """Response for POST /api/run."""

    success: bool
    task: str
    report: str
    economic_trace: list
    total_spent_wei: int
    total_spent_usdc: float
    services_used: list[str]
    kite_tx_hashes: list[str]
    session_id: str
    completed_at: str
    error: Optional[str] = None
    anthropic_used: Optional[bool] = None


class StatusResponse(BaseModel):
    """Response for GET /api/run/:session_id/status."""

    session_id: str
    status: str
    progress: Optional[str] = None
    result: Optional[dict] = None


# ─── Endpoints ──────────────────────────────────────────────────────────────


@app.get("/health")
async def health():
    """Health check endpoint."""
    private_key_set = bool(os.environ.get("CONSUMER_PRIVATE_KEY"))
    registry_url = os.environ.get("REGISTRY_URL", "http://localhost:3003")
    return {
        "status": "ok" if private_key_set else "degraded",
        "service": "consumer-agent",
        "version": "1.0.0",
        "private_key_configured": private_key_set,
        "registry_url": registry_url,
        "anthropic_available": bool(os.environ.get("ANTHROPIC_API_KEY")),
        "uptime": asyncio.get_event_loop().time(),
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }


@app.post("/api/run", response_model=RunResponse)
async def run_task(request: RunRequest):
    """Submit a task for the consumer agent to execute.

    The agent will:
    1. Query the NetAgent Registry for recommended services
    2. Call the top-ranked service for data gathering
    3. Call the second-ranked service for verification
    4. Synthesize a final report

    Timeout: 90 seconds.
    """
    # Validate private key
    if not os.environ.get("CONSUMER_PRIVATE_KEY"):
        raise HTTPException(
            status_code=503,
            detail="Consumer agent not configured: CONSUMER_PRIVATE_KEY not set",
        )

    # Convert budget to wei
    budget_wei = int(request.budget_usdc * 1e18)

    # Generate session ID
    session_id = f"api-{int(time.time())}-{id(request) % 10000}"

    # Track the job
    running_jobs[session_id] = {
        "status": "running",
        "started_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "task": request.task,
        "budget_usdc": request.budget_usdc,
    }

    try:
        # Execute with timeout
        agent = ConsumerAgent(budget_wei=budget_wei, session_id=session_id)
        result: AgentResult = await asyncio.wait_for(
            agent.execute_task(request.task),
            timeout=90.0,
        )

        # Update job tracking
        running_jobs[session_id]["status"] = "completed"
        running_jobs[session_id]["result"] = result.__dict__

        return RunResponse(
            success=result.success,
            task=result.task,
            report=result.report,
            economic_trace=[vars(s) for s in result.economic_trace],
            total_spent_wei=result.total_spent_wei,
            total_spent_usdc=result.total_spent_usdc,
            services_used=result.services_used,
            kite_tx_hashes=result.kite_tx_hashes,
            session_id=result.session_id,
            completed_at=result.completed_at,
            error=result.error,
            anthropic_used=result.anthropic_used,
        )

    except asyncio.TimeoutError:
        running_jobs[session_id]["status"] = "timeout"
        raise HTTPException(
            status_code=408,
            detail=f"Task execution timed out after 90 seconds. Session: {session_id}",
        )

    except ValueError as e:
        running_jobs[session_id]["status"] = "error"
        raise HTTPException(status_code=400, detail=str(e))

    except Exception as e:
        running_jobs[session_id]["status"] = "error"
        raise HTTPException(
            status_code=500,
            detail=f"Task execution failed: {str(e)}",
        )


@app.get("/api/run/{session_id}/status", response_model=StatusResponse)
async def get_status(session_id: str):
    """Get the status of a running or completed job."""
    if session_id not in running_jobs:
        raise HTTPException(status_code=404, detail="Session not found")

    job = running_jobs[session_id]
    return StatusResponse(
        session_id=session_id,
        status=job["status"],
        progress=job.get("progress"),
        result=job.get("result"),
    )


# ─── Main ───────────────────────────────────────────────────────────────────


def main() -> None:
    """Start the FastAPI server."""
    import uvicorn

    port = int(os.environ.get("PORT", "3004"))
    uvicorn.run(
        "src.api:app",
        host="0.0.0.0",
        port=port,
        reload=False,
        log_level="info",
    )
