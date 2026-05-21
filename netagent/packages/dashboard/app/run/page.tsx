"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  useRunExecution,
  useAgentHealth,
  formatKXUSD,
  type AgentStep,
} from "@/lib/agentApi";
import { useServiceScores } from "@/lib/contractReader";
import { StatusDot } from "@/components/ui/StatusDot";
import { cn } from "@/lib/utils";
import {
  Play,
  Loader2,
  AlertTriangle,
  Download,
  ExternalLink,
  CheckCircle2,
  XCircle,
  SkipForward,
} from "lucide-react";

// ─── Example Tasks ──────────────────────────────────────────────

const EXAMPLE_TASKS = [
  "Assess the reliability of top 5 AI coding assistants in 2025",
  "Compare pricing of major cloud AI API providers",
  "Verify claims about Bitcoin's energy consumption",
];

// ─── Budget Slider ──────────────────────────────────────────────

function BudgetSlider({
  value,
  onChange,
}: {
  value: number;
  onChange: (v: number) => void;
}) {
  const min = 0.005;
  const max = 0.2;
  const step = 0.005;
  const percent = ((value - min) / (max - min)) * 100;

  // Rough estimates
  const estimatedHops = Math.min(Math.ceil(value / 0.005), 8);
  const estimatedCost = (estimatedHops * 0.005 + 0.001).toFixed(3);

  return (
    <div>
      <label className="flex items-center justify-between mb-2">
        <span className="text-xs text-na-text-muted uppercase tracking-wide">
          Budget
        </span>
        <span className="text-sm font-mono text-na-text-primary">
          ${value.toFixed(3)} KXUSD
        </span>
      </label>
      <div className="relative">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="w-full h-2 rounded-full appearance-none cursor-pointer"
          style={{
            background: `linear-gradient(to right, var(--na-accent-default) 0%, var(--na-accent-default) ${percent}%, var(--na-border-default) ${percent}%, var(--na-border-default) 100%)`,
          }}
        />
        <style jsx>{`
          input[type="range"]::-webkit-slider-thumb {
            -webkit-appearance: none;
            width: 16px;
            height: 16px;
            border-radius: 50%;
            background: var(--na-accent-bright);
            border: 2px solid var(--na-elevated);
            cursor: pointer;
            box-shadow: 0 0 6px rgba(var(--na-accent-bright-rgb), 0.4);
          }
          input[type="range"]::-moz-range-thumb {
            width: 16px;
            height: 16px;
            border-radius: 50%;
            background: var(--na-accent-bright);
            border: 2px solid var(--na-elevated);
            cursor: pointer;
          }
        `}</style>
      </div>
      <div className="flex items-center justify-between mt-1.5">
        <span className="text-[10px] font-mono text-na-text-muted">
          ${min.toFixed(3)}
        </span>
        <span className="text-[10px] font-mono text-na-text-muted">
          Est. {estimatedHops} hops | ~${estimatedCost} cost
        </span>
        <span className="text-[10px] font-mono text-na-text-muted">
          ${max.toFixed(3)}
        </span>
      </div>
    </div>
  );
}

// ─── Live Step Row (minimal, for run page) ──────────────────────

function LiveStepRow({
  step,
  isLast,
}: {
  step: AgentStep;
  isLast: boolean;
}) {
  const isFailed = step.tx_ref === "failed";
  const isSkipped = step.tx_ref.startsWith("skipped-");

  return (
    <div className="flex items-center gap-3 py-1.5 px-2 font-mono text-xs">
      {isFailed ? (
        <XCircle className="w-3.5 h-3.5 text-na-offline flex-shrink-0" />
      ) : isSkipped ? (
        <SkipForward className="w-3.5 h-3.5 text-na-text-muted flex-shrink-0" />
      ) : (
        <CheckCircle2 className="w-3.5 h-3.5 text-na-online flex-shrink-0" />
      )}
      <span className="text-na-text-muted w-6 shrink-0">
        #{step.step_num}
      </span>
      <span className="text-na-text-primary w-32 shrink-0 truncate">
        {step.action.replace(/_/g, " ")}
      </span>
      <span className="text-na-text-secondary w-28 shrink-0 truncate">
        {step.service_name}
      </span>
      <span className="text-na-text-code w-20 shrink-0">
        {formatKXUSD(step.amount_spent_wei)} KXUSD
      </span>
      <span className="text-na-text-muted ml-auto">
        {step.latency_ms > 0 ? `${step.latency_ms}ms` : "—"}
      </span>
    </div>
  );
}

// ─── Run Agent Page ─────────────────────────────────────────────

export default function RunAgentPage() {
  const router = useRouter();
  const { data: servicesData } = useServiceScores();
  const { data: agentHealthy } = useAgentHealth();
  const {
    isRunning,
    statusMessage,
    result,
    error: runError,
    steps,
    execute,
    reset,
  } = useRunExecution();

  const [task, setTask] = useState("");
  const [budget, setBudget] = useState(0.05);

  const services = servicesData?.services ?? [];
  const healthyServices = services.filter((s) => s.isHealthy);
  const hasDegradedNetwork = healthyServices.length === 0;

  const handleRun = async () => {
    if (!task.trim() || isRunning) return;
    await execute(task.trim(), budget);
  };

  const handleExampleClick = (exampleTask: string) => {
    setTask(exampleTask);
  };

  const handleViewTrace = () => {
    if (result) {
      // In a real app, we'd pass the session ID via URL params
      router.push("/traces");
    }
  };

  const handleExportJSON = () => {
    if (!result) return;
    const blob = new Blob([JSON.stringify(result, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `netagent-result-${result.session_id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="animate-fade-in max-w-2xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-lg font-semibold text-na-text-primary">
          Run Agent
        </h1>
        <p className="text-sm text-na-text-secondary mt-1">
          Execute a task using NetAgent&apos;s service quality routing
        </p>
      </div>

      {/* Network warning */}
      {hasDegradedNetwork && (
        <div className="bg-na-offline/[0.1] border border-na-offline/30 rounded-sm p-3 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-na-offline flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm text-na-offline font-medium">
              Degraded Network
            </p>
            <p className="text-xs text-na-text-secondary mt-0.5">
              Registry shows no healthy services. Agent will attempt with available services.
            </p>
          </div>
        </div>
      )}

      {/* Task input section */}
      <div className="bg-na-surface border border-na-border-default rounded-sm p-4 space-y-4">
        {/* Task textarea */}
        <div>
          <label className="block text-xs text-na-text-muted uppercase tracking-wide mb-1.5">
            Task Description
          </label>
          <textarea
            value={task}
            onChange={(e) => setTask(e.target.value)}
            placeholder="Describe your task..."
            rows={6}
            className={cn(
              "w-full bg-na-base border border-na-border-default rounded-sm p-3",
              "text-sm text-na-text-primary placeholder:text-na-text-muted font-mono",
              "focus:outline-none focus:border-na-accent-bright transition-colors",
              "resize-none leading-relaxed"
            )}
          />
        </div>

        {/* Example task chips */}
        <div>
          <span className="text-[10px] text-na-text-muted uppercase tracking-wide">
            Example tasks
          </span>
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            {EXAMPLE_TASKS.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => handleExampleClick(ex)}
                className={cn(
                  "bg-na-surface border border-na-border-default hover:border-na-border-strong",
                  "text-xs text-na-text-secondary rounded-sm px-2 py-1",
                  "transition-colors duration-100 text-left"
                )}
              >
                {ex}
              </button>
            ))}
          </div>
        </div>

        {/* Budget slider */}
        <BudgetSlider value={budget} onChange={setBudget} />

        {/* Run button */}
        <button
          type="button"
          onClick={handleRun}
          disabled={isRunning || !task.trim()}
          className={cn(
            "w-full h-10 flex items-center justify-center gap-2 text-sm font-medium",
            "bg-na-accent-default text-na-base rounded-sm",
            "hover:bg-na-accent-bright transition-colors duration-100",
            "disabled:opacity-40 disabled:cursor-not-allowed",
            "active:scale-[0.99]"
          )}
        >
          {isRunning ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              {statusMessage}
            </>
          ) : (
            <>
              <Play className="w-4 h-4" />
              Execute Agent Task
            </>
          )}
        </button>
      </div>

      {/* Live execution panel */}
      {(isRunning || steps.length > 0) && (
        <div className="bg-na-base border border-na-border-faint rounded-sm overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b border-na-border-faint">
            <div className="flex items-center gap-2">
              {isRunning && (
                <StatusDot status="pending" size="sm" />
              )}
              <span className="text-xs font-mono text-na-text-secondary">
                {isRunning ? "Executing Pipeline" : "Execution Complete"}
              </span>
            </div>
            <span className="text-[10px] font-mono text-na-text-muted">
              {steps.length} step{steps.length !== 1 ? "s" : ""}
            </span>
          </div>
          <div className="divide-y divide-na-border-faint">
            {steps.map((step, idx) => (
              <LiveStepRow
                key={`${step.step_num}-${step.timestamp}`}
                step={step}
                isLast={idx === steps.length - 1}
              />
            ))}
            {isRunning && (
              <div className="flex items-center gap-3 py-2 px-2 animate-pulse">
                <Loader2 className="w-3.5 h-3.5 text-na-accent-bright animate-spin" />
                <span className="text-xs font-mono text-na-text-muted">
                  {statusMessage}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Result */}
      {result && !isRunning && (
        <div className="space-y-4 animate-fade-in">
          {/* Report card */}
          {result.report && (
            <div className="bg-na-surface border border-na-border-default rounded-sm p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <StatusDot
                    status={result.success ? "online" : "offline"}
                    size="md"
                  />
                  <h3 className="text-sm font-medium text-na-text-primary">
                    {result.success ? "Report Generated" : "Execution Failed"}
                  </h3>
                </div>
                <span className="text-[10px] font-mono text-na-text-muted">
                  {result.anthropic_used ? "Claude-enhanced" : "Template report"}
                </span>
              </div>
              <div className="text-sm text-na-text-primary leading-relaxed whitespace-pre-wrap">
                {result.report}
              </div>
            </div>
          )}

          {/* Error card */}
          {runError && (
            <div className="bg-na-offline/[0.08] border border-na-offline/30 rounded-sm p-4">
              <h3 className="text-sm font-medium text-na-offline mb-1">
                Error
              </h3>
              <p className="text-xs text-na-text-secondary font-mono">
                {runError}
              </p>
            </div>
          )}

          {/* Action buttons */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleViewTrace}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium bg-na-accent-default text-na-base rounded-sm hover:bg-na-accent-bright transition-colors"
            >
              <ExternalLink className="w-3 h-3" />
              View Full Trace
            </button>
            <button
              type="button"
              onClick={handleExportJSON}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium bg-na-surface border border-na-border-default text-na-text-secondary rounded-sm hover:border-na-border-strong transition-colors"
            >
              <Download className="w-3 h-3" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={reset}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-na-text-muted hover:text-na-text-secondary transition-colors ml-auto"
            >
              Run Again
            </button>
          </div>
        </div>
      )}

      {/* Available services */}
      {!isRunning && !result && (
        <div>
          <h3 className="text-xs text-na-text-muted uppercase tracking-wide mb-2">
            Available Services
          </h3>
          {healthyServices.length === 0 ? (
            <div className="text-xs text-na-text-muted py-2">
              No healthy services detected. The network may be starting up.
            </div>
          ) : (
            <div className="space-y-1">
              {healthyServices.map((svc) => (
                <div
                  key={svc.address}
                  className="flex items-center gap-3 px-3 py-1.5 bg-na-surface border border-na-border-faint rounded-sm"
                >
                  <StatusDot status="online" size="sm" />
                  <span className="text-xs text-na-text-primary flex-shrink-0">
                    {svc.name}
                  </span>
                  <span className="text-[10px] font-mono text-na-text-muted ml-auto">
                    {svc.category}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
