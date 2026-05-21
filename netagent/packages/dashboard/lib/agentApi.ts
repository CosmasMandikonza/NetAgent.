"use client";

import axios from "axios";
import { useQuery } from "@tanstack/react-query";
import { useState, useCallback } from "react";

// ─── Configuration ──────────────────────────────────────────────

const CONSUMER_AGENT_URL =
  typeof window !== "undefined"
    ? process.env.NEXT_PUBLIC_CONSUMER_AGENT_URL || "http://localhost:3004"
    : "http://localhost:3004";

// ─── Types (mirrors Python dataclasses) ─────────────────────────

export interface AgentStep {
  step_num: number;
  action: string;
  service_name: string;
  service_address: string;
  amount_spent_wei: number;
  tx_ref: string;
  input_summary: string;
  output_summary: string;
  latency_ms: number;
  timestamp: number;
}

export interface AgentResult {
  success: boolean;
  task: string;
  report: string;
  economic_trace: AgentStep[];
  total_spent_wei: number;
  total_spent_usdc: number;
  services_used: string[];
  kite_tx_hashes: string[];
  session_id: string;
  completed_at: string;
  error: string | null;
  anthropic_used: boolean | null;
}

export interface RunStatus {
  session_id: string;
  status: "running" | "completed" | "error" | "timeout";
  progress: string | null;
  result: AgentResult | null;
}

export type RunStatusBadge = "COMPLETE" | "FAILED" | "RUNNING";

// ─── API Functions ──────────────────────────────────────────────

/**
 * POST /api/run — submit a task to the consumer agent.
 */
export async function submitRun(
  task: string,
  budgetUsdc: number
): Promise<AgentResult> {
  const { data } = await axios.post<AgentResult>(
    `${CONSUMER_AGENT_URL}/api/run`,
    { task, budget_usdc: budgetUsdc },
    { timeout: 120_000 } // 2 min — agent can take up to 90s
  );
  return data;
}

/**
 * GET /api/run/:session_id/status — poll job status.
 */
export async function fetchRunStatus(
  sessionId: string
): Promise<RunStatus> {
  const { data } = await axios.get<RunStatus>(
    `${CONSUMER_AGENT_URL}/api/run/${sessionId}/status`,
    { timeout: 10_000 }
  );
  return data;
}

/**
 * GET /health — check if the consumer agent is reachable.
 */
export async function checkAgentHealth(): Promise<boolean> {
  try {
    await axios.get(`${CONSUMER_AGENT_URL}/health`, { timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

// ─── Hook: useAgentHealth ───────────────────────────────────────

export function useAgentHealth() {
  return useQuery({
    queryKey: ["agentHealth"],
    queryFn: checkAgentHealth,
    staleTime: 15_000,
    refetchInterval: 15_000,
    retry: 1,
  });
}

// ─── Hook: useRunExecution ──────────────────────────────────────

interface RunExecutionState {
  isRunning: boolean;
  statusMessage: string;
  result: AgentResult | null;
  error: string | null;
  steps: AgentStep[];
}

const STATUS_MESSAGES = [
  "Consulting registry...",
  "Querying recommended services...",
  "Executing pipeline...",
  "Gathering data from services...",
  "Verifying results...",
  "Synthesizing report...",
];

/**
 * Hook to manage a full agent run lifecycle.
 * Handles submit → poll → complete with step-by-step status messages.
 */
export function useRunExecution() {
  const [state, setState] = useState<RunExecutionState>({
    isRunning: false,
    statusMessage: "",
    result: null,
    error: null,
    steps: [],
  });

  const execute = useCallback(
    async (task: string, budgetUsdc: number) => {
      setState({
        isRunning: true,
        statusMessage: "Submitting task...",
        result: null,
        error: null,
        steps: [],
      });

      let msgIdx = 0;
      const msgInterval = setInterval(() => {
        msgIdx = Math.min(msgIdx + 1, STATUS_MESSAGES.length - 1);
        setState((prev) => ({
          ...prev,
          statusMessage: STATUS_MESSAGES[msgIdx],
        }));
      }, 4000);

      try {
        const result = await submitRun(task, budgetUsdc);
        clearInterval(msgInterval);

        setState({
          isRunning: false,
          statusMessage: "Complete",
          result,
          error: null,
          steps: result.economic_trace,
        });

        return result;
      } catch (err: any) {
        clearInterval(msgInterval);
        const message =
          err?.response?.data?.detail || err?.message || "Execution failed";

        setState((prev) => ({
          ...prev,
          isRunning: false,
          statusMessage: "Failed",
          result: null,
          error: message,
        }));

        return null;
      }
    },
    []
  );

  const reset = useCallback(() => {
    setState({
      isRunning: false,
      statusMessage: "",
      result: null,
      error: null,
      steps: [],
    });
  }, []);

  return { ...state, execute, reset };
}

// ─── Mock Data for Demo ─────────────────────────────────────────

/** Generate demo agent runs for the traces page when the API is unavailable. */
export function getMockRuns(): AgentResult[] {
  const now = Date.now();
  return [
    {
      success: true,
      task: "Assess the reliability of top 5 AI coding assistants in 2025",
      report:
        "RESEARCH REPORT: Reliability of Top AI Coding Assistants (2025)\n\nData Gathering: 5 sources found.\n\nTop Findings:\n- GitHub Copilot leads with 87% adoption: Enterprise teams report significant productivity gains with Copilot's context-aware suggestions\n- Cursor shows 92% code acceptance rate: Independent benchmarks show Cursor's multi-file reasoning achieves highest acceptance\n- Claude Code excels at refactoring: Developer surveys show 4.2x faster large-scale code transformations\n- Codeium offers best free tier: Open-source contributors rate Codeium's gratis offering highest for accuracy\n- Tabnine prioritizes privacy: On-premises deployment option makes it the choice for regulated industries\n\nVerification: 3/3 claims supported. Confidence: 84%\n\nEconomic Summary: 4 steps executed, 0.031 KXUSD spent across 3 services.",
      economic_trace: [
        {
          step_num: 0,
          action: "query_registry",
          service_name: "RegistryAPI",
          service_address: "0x3A7d...9c1F",
          amount_spent_wei: 1000000000000000,
          tx_ref: "0xab12cd34ef5678901234567890abcdef1234567890abcdef1234567890abcdef",
          input_summary: "task: Assess the reliability of top 5 AI coding assistants in 2025",
          output_summary: "Got 3 recommendations",
          latency_ms: 142,
          timestamp: (now - 120000) / 1000,
        },
        {
          step_num: 1,
          action: "data_gathering",
          service_name: "DataExtract",
          service_address: "0x5B8e...2d4A",
          amount_spent_wei: 10000000000000000,
          tx_ref: "0xbc23de45ab6789012345678901bcdef2345678901bcdef2345678901bcdef2345",
          input_summary: "query: Assess the reliability of top 5 AI coding assistants in 2025",
          output_summary: "Got 5 results, top: GitHub Copilot leads with 87% adoption",
          latency_ms: 1284,
          timestamp: (now - 118000) / 1000,
        },
        {
          step_num: 2,
          action: "verification",
          service_name: "FactCheck",
          service_address: "0x7C9f...6e8B",
          amount_spent_wei: 5000000000000000,
          tx_ref: "0xcd34ef56bc7890123456789012cdef0123456789012cdef0123456789012cdef01",
          input_summary: "claims: GitHub Copilot leads with 87%; Cursor shows 92%; Claude Code excels",
          output_summary: "3/3 claims supported",
          latency_ms: 3421,
          timestamp: (now - 114000) / 1000,
        },
        {
          step_num: 3,
          action: "report_synthesis",
          service_name: "ConsumerAgent",
          service_address: "0x1D2a...8b3C",
          amount_spent_wei: 0,
          tx_ref: "local-synthesis",
          input_summary: "5 data results + 3 verified claims",
          output_summary: "Report generated (423 words)",
          latency_ms: 89,
          timestamp: (now - 113000) / 1000,
        },
      ],
      total_spent_wei: 16000000000000000,
      total_spent_usdc: 0.016,
      services_used: ["RegistryAPI", "DataExtract", "FactCheck"],
      kite_tx_hashes: [
        "0xab12cd34ef5678901234567890abcdef1234567890abcdef1234567890abcdef",
        "0xbc23de45ab6789012345678901bcdef2345678901bcdef2345678901bcdef2345",
        "0xcd34ef56bc7890123456789012cdef0123456789012cdef0123456789012cdef01",
      ],
      session_id: "demo-001",
      completed_at: new Date(now - 113000).toISOString(),
      error: null,
      anthropic_used: true,
    },
    {
      success: true,
      task: "Compare pricing of major cloud AI API providers",
      report:
        "RESEARCH REPORT: Cloud AI API Pricing Comparison\n\nData Gathering: 4 sources found.\n\nTop Findings:\n- OpenAI GPT-4o: $5/1M input tokens, $15/1M output tokens\n- Anthropic Claude 3.5 Sonnet: $3/1M input, $15/1M output\n- Google Gemini 1.5 Pro: $1.25/1M input, $5/1M output\n- AWS Bedrock: Aggregated pricing with volume discounts\n\nVerification: 2/3 claims supported. Confidence: 72%\n\nEconomic Summary: 4 steps executed, 0.028 KXUSD spent across 3 services.",
      economic_trace: [
        {
          step_num: 0,
          action: "query_registry",
          service_name: "RegistryAPI",
          service_address: "0x3A7d...9c1F",
          amount_spent_wei: 1000000000000000,
          tx_ref: "0xde45fg67cd8901234567890123defg1234567890123defg1234567890123defg12",
          input_summary: "task: Compare pricing of major cloud AI API providers",
          output_summary: "Got 2 recommendations",
          latency_ms: 98,
          timestamp: (now - 3600000) / 1000,
        },
        {
          step_num: 1,
          action: "data_gathering",
          service_name: "DataExtract",
          service_address: "0x5B8e...2d4A",
          amount_spent_wei: 10000000000000000,
          tx_ref: "0xef56gh78de9012345678901234efgh2345678901234efgh2345678901234efgh23",
          input_summary: "query: Compare pricing of major cloud AI API providers",
          output_summary: "Got 4 results, top: OpenAI GPT-4o pricing structure",
          latency_ms: 2103,
          timestamp: (now - 3598000) / 1000,
        },
        {
          step_num: 2,
          action: "verification",
          service_name: "FactCheck",
          service_address: "0x7C9f...6e8B",
          amount_spent_wei: 5000000000000000,
          tx_ref: "0xf067hi89ef0123456789012345fghi3456789012345fghi3456789012345fghi34",
          input_summary: "claims: GPT-4o pricing; Claude 3.5 Sonnet pricing; Gemini pricing",
          output_summary: "2/3 claims supported",
          latency_ms: 2876,
          timestamp: (now - 3595000) / 1000,
        },
        {
          step_num: 3,
          action: "report_synthesis",
          service_name: "ConsumerAgent",
          service_address: "0x1D2a...8b3C",
          amount_spent_wei: 0,
          tx_ref: "local-synthesis",
          input_summary: "4 data results + 2 verified claims",
          output_summary: "Report generated (389 words)",
          latency_ms: 67,
          timestamp: (now - 3594000) / 1000,
        },
      ],
      total_spent_wei: 16000000000000000,
      total_spent_usdc: 0.016,
      services_used: ["RegistryAPI", "DataExtract", "FactCheck"],
      kite_tx_hashes: [
        "0xde45fg67cd8901234567890123defg1234567890123defg1234567890123defg12",
        "0xef56gh78de9012345678901234efgh2345678901234efgh2345678901234efgh23",
        "0xf067hi89ef0123456789012345fghi3456789012345fghi3456789012345fghi34",
      ],
      session_id: "demo-002",
      completed_at: new Date(now - 3594000).toISOString(),
      error: null,
      anthropic_used: false,
    },
    {
      success: false,
      task: "Verify claims about Bitcoin's energy consumption",
      report: "",
      economic_trace: [
        {
          step_num: 0,
          action: "query_registry",
          service_name: "RegistryAPI",
          service_address: "0x3A7d...9c1F",
          amount_spent_wei: 1000000000000000,
          tx_ref: "0x0178ij90fg1234567890123456ghij4567890123456ghij4567890123456ghij45",
          input_summary: "task: Verify claims about Bitcoin's energy consumption",
          output_summary: "Got 2 recommendations",
          latency_ms: 112,
          timestamp: (now - 7200000) / 1000,
        },
        {
          step_num: 1,
          action: "data_gathering",
          service_name: "DataExtract",
          service_address: "0x5B8e...2d4A",
          amount_spent_wei: 0,
          tx_ref: "failed",
          input_summary: "query: Verify claims about Bitcoin's energy consumption",
          output_summary: "FAILED: Service timeout after 10s",
          latency_ms: 10000,
          timestamp: (now - 7198000) / 1000,
        },
      ],
      total_spent_wei: 1000000000000000,
      total_spent_usdc: 0.001,
      services_used: ["RegistryAPI"],
      kite_tx_hashes: [
        "0x0178ij90fg1234567890123456ghij4567890123456ghij4567890123456ghij45",
      ],
      session_id: "demo-003",
      completed_at: new Date(now - 7198000).toISOString(),
      error: "Data gathering step failed — service timeout",
      anthropic_used: null,
    },
  ];
}

// ─── Utility ────────────────────────────────────────────────────

/** Format wei to KXUSD display string */
export function formatKXUSD(wei: number): string {
  const kxusd = wei / 1e18;
  if (kxusd < 0.001) return "<0.001";
  return `$${kxusd.toFixed(3)}`;
}

/** Map run status to badge text */
export function runStatusBadge(run: AgentResult): RunStatusBadge {
  if (run.success) return "COMPLETE";
  if (run.error) return "FAILED";
  return "RUNNING";
}
