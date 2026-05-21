import axios from "axios";

// ─── Types ──────────────────────────────────────────────────────────────────

export type Verdict = "SUPPORTED" | "DISPUTED" | "UNVERIFIABLE";

export interface ClaimResult {
  claim: string;
  verdict: Verdict;
  confidence: number;
  sources: string[];
  reasoning: string;
}

export interface VerificationResult {
  claims: ClaimResult[];
  overallReliability: number;
  processedAt: string;
  processingMs: number;
  anthropicUsed?: boolean;
  anthropicFallbackReason?: string;
}

// ─── DuckDuckGo Evidence Gathering ──────────────────────────────────────────

interface DuckDuckGoResponse {
  AbstractText?: string;
  AbstractTitle?: string;
  AbstractURL?: string;
  AbstractSource?: string;
  RelatedTopics?: Array<{
    Text?: string;
    FirstURL?: string;
    Result?: string;
    Name?: string;
    Topics?: Array<{ Text?: string; FirstURL?: string; Name?: string }>;
  }>;
  Heading?: string;
}

interface EvidenceItem {
  snippet: string;
  source: string;
}

/**
 * Fetches evidence snippets from DuckDuckGo for a given claim.
 * Collects up to `maxSnippets` items from AbstractText and RelatedTopics.
 */
async function gatherEvidence(
  claim: string,
  maxSnippets: number = 8
): Promise<EvidenceItem[]> {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(claim)}&format=json&no_html=1`;

  try {
    const response = await axios.get<DuckDuckGoResponse>(url, {
      timeout: 10000,
      headers: {
        "User-Agent": "NetAgent-FactCheck/1.0 (compatible; bot; +https://netagent.dev)",
        Accept: "application/json",
      },
      validateStatus: (status) => status < 500,
    });

    if (response.status === 429) {
      throw Object.assign(new Error("DuckDuckGo rate limit exceeded"), {
        statusCode: 429,
      });
    }

    if (response.status !== 200) {
      return [];
    }

    const data = response.data;
    const evidence: EvidenceItem[] = [];

    // Primary abstract result
    if (data.AbstractText) {
      evidence.push({
        snippet: data.AbstractText,
        source: data.AbstractURL || "https://duckduckgo.com",
      });
    }

    // Related topics (flatten nested)
    if (data.RelatedTopics) {
      for (const topic of data.RelatedTopics) {
        if (evidence.length >= maxSnippets) break;

        if (topic.Topics && Array.isArray(topic.Topics)) {
          for (const subTopic of topic.Topics) {
            if (evidence.length >= maxSnippets) break;
            if (subTopic.Text) {
              evidence.push({
                snippet: subTopic.Text,
                source: subTopic.FirstURL || "https://duckduckgo.com",
              });
            }
          }
        } else if (topic.Text) {
          evidence.push({
            snippet: topic.Text,
            source: topic.FirstURL || "https://duckduckgo.com",
          });
        }
      }
    }

    return evidence;
  } catch (err) {
    if ((err as any)?.statusCode === 429) throw err;
    console.warn(
      `DuckDuckGo evidence gathering failed for "${claim.slice(0, 50)}": ${
        err instanceof Error ? err.message : String(err)
      }`
    );
    return [];
  }
}

// ─── Heuristic Verdict ─────────────────────────────────────────────────────

/**
 * Contradicting indicator words: if these appear near claim terms in evidence,
 * the claim is likely disputed.
 */
const CONTRADICTING_WORDS = [
  "false", "incorrect", "wrong", "debunked", "misleading", "inaccurate",
  "fabricated", "disputed", "refuted", "denied", "rejected", "myth",
  "hoax", "unfounded", "baseless", "unsupported", "contradicted",
];

/**
 * Supporting indicator words: if these appear near claim terms, the claim
 * has corroboration.
 */
const SUPPORTING_WORDS = [
  "confirmed", "verified", "proven", "true", "accurate", "correct",
  "established", "validated", "corroborated", "demonstrated", "evidence",
  "according to", "reported", "documented", "found that", "shows that",
];

/**
 * Determines a heuristic verdict for a claim based on gathered evidence.
 *
 * Rules:
 * - If claim terms appear in 3+ snippets without contradictions → SUPPORTED (0.7-0.9)
 * - If contradicting words found in evidence → DISPUTED (0.4-0.6)
 * - Otherwise → UNVERIFIABLE (0.3)
 */
function heuristicVerdict(
  claim: string,
  evidence: EvidenceItem[]
): { verdict: Verdict; confidence: number; reasoning: string; sources: string[] } {
  const claimTerms = claim
    .toLowerCase()
    .split(/[\s\-_,.;:!?()[\]{}"'\/\\]+/)
    .filter((t) => t.length > 2)
    .filter((w) => !["the", "and", "that", "this", "with", "from", "have", "been", "were", "they", "their", "which", "would", "could", "should", "about", "other", "these", "those", "than", "into", "also", "some"].includes(w));

  const sources: string[] = [];
  let supportingCount = 0;
  let contradictingCount = 0;
  let termMatchCount = 0;

  for (const item of evidence) {
    const snippetLower = item.snippet.toLowerCase();

    // Check how many claim terms appear in this snippet
    const matchedTerms = claimTerms.filter((term) => snippetLower.includes(term));
    if (matchedTerms.length >= Math.ceil(claimTerms.length * 0.3)) {
      termMatchCount++;
      sources.push(item.source);
    }

    // Check for contradicting language
    const hasContradicting = CONTRADICTING_WORDS.some((word) =>
      snippetLower.includes(word)
    );
    if (hasContradicting && matchedTerms.length > 0) {
      contradictingCount++;
    }

    // Check for supporting language
    const hasSupporting = SUPPORTING_WORDS.some((word) =>
      snippetLower.includes(word)
    );
    if (hasSupporting && matchedTerms.length > 0) {
      supportingCount++;
    }
  }

  // Determine verdict
  if (contradictingCount > 0 && contradictingCount >= supportingCount) {
    const confidence = Math.min(0.4 + contradictingCount * 0.05, 0.6);
    return {
      verdict: "DISPUTED",
      confidence: Math.round(confidence * 100) / 100,
      reasoning: `Found ${contradictingCount} contradicting evidence(s) vs ${supportingCount} supporting`,
      sources,
    };
  }

  if (termMatchCount >= 3 && supportingCount > 0) {
    const confidence = Math.min(0.7 + supportingCount * 0.05, 0.9);
    return {
      verdict: "SUPPORTED",
      confidence: Math.round(confidence * 100) / 100,
      reasoning: `Claim terms found in ${termMatchCount} sources with ${supportingCount} supporting evidence(s)`,
      sources,
    };
  }

  if (termMatchCount >= 3) {
    // Terms match but no explicit supporting language — still likely supported
    return {
      verdict: "SUPPORTED",
      confidence: 0.7,
      reasoning: `Claim terms found in ${termMatchCount} sources but no explicit corroboration language`,
      sources,
    };
  }

  return {
    verdict: "UNVERIFIABLE",
    confidence: 0.3,
    reasoning: `Insufficient evidence: only ${termMatchCount} relevant source(s) found`,
    sources,
  };
}

// ─── Claude AI Verdict (optional) ──────────────────────────────────────────

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const CLAUDE_MODEL = "claude-haiku-4-5-20251001";
const CLAUDE_TIMEOUT_MS = 8000;

interface ClaudeVerdict {
  verdict: Verdict;
  confidence: number;
  reasoning: string;
}

/**
 * Uses Claude (Anthropic API) for a more nuanced fact-check verdict.
 * Falls back gracefully on timeout, parse failure, or missing API key.
 *
 * Prompt is strict: requests ONLY JSON with verdict, confidence, reasoning (≤20 words).
 * Max 200 output tokens per claim.
 */
async function claudeVerdict(
  claim: string,
  snippets: string
): Promise<ClaudeVerdict | null> {
  if (!ANTHROPIC_API_KEY) {
    return null;
  }

  const prompt = `You are a fact-checker. Given claim: '${claim}'. Evidence: '${snippets}'. Return ONLY JSON: {verdict: 'SUPPORTED'|'DISPUTED'|'UNVERIFIABLE', confidence: 0.0-1.0, reasoning: '<20 words max>'}`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), CLAUDE_TIMEOUT_MS);

    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: CLAUDE_MODEL,
        max_tokens: 200,
        messages: [{ role: "user", content: prompt }],
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!response.ok) {
      console.warn(
        `Claude API returned ${response.status}, falling back to heuristic`
      );
      return null;
    }

    const data = (await response.json()) as {
      content?: Array<{ type: string; text: string }>;
    };

    const text = data.content?.[0]?.text;
    if (!text) {
      console.warn("Claude returned empty content, falling back to heuristic");
      return null;
    }

    // Parse the JSON from Claude's response
    // Claude may wrap JSON in markdown code blocks — strip those
    const jsonStr = text
      .replace(/```json\s*/g, "")
      .replace(/```\s*/g, "")
      .trim();

    const parsed = JSON.parse(jsonStr);

    // Validate shape
    if (
      !["SUPPORTED", "DISPUTED", "UNVERIFIABLE"].includes(parsed.verdict) ||
      typeof parsed.confidence !== "number" ||
      parsed.confidence < 0 ||
      parsed.confidence > 1 ||
      typeof parsed.reasoning !== "string"
    ) {
      console.warn(
        "Claude response has invalid shape, falling back to heuristic:",
        jsonStr
      );
      return null;
    }

    return {
      verdict: parsed.verdict,
      confidence: Math.round(parsed.confidence * 100) / 100,
      reasoning: parsed.reasoning,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      console.warn("Claude API timeout (>8s), falling back to heuristic");
      throw Object.assign(new Error("Claude API timeout"), {
        isTimeout: true,
      });
    }
    console.warn(
      "Claude API call failed, falling back to heuristic:",
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }
}

// ─── Main Verification Function ────────────────────────────────────────────

/**
 * Verifies a list of claims against web evidence.
 *
 * For each claim:
 * 1. Gathers evidence via DuckDuckGo Instant Answer API
 * 2. Applies heuristic verdict (term matching + indicator words)
 * 3. If ANTHROPIC_API_KEY is set: attempts Claude for a better verdict
 *    - Falls back to heuristic on timeout (>8s) or parse failure
 *
 * @param claims - Array of claim strings (max 5)
 * @param context - Optional context for the verification
 * @returns VerificationResult with per-claim verdicts and overall reliability
 */
export async function verifyClaims(
  claims: string[],
  context?: string
): Promise<VerificationResult> {
  const startTime = performance.now();
  const results: ClaimResult[] = [];
  let anthropicUsed = false;
  let anthropicFallbackReason: string | undefined;

  for (const claim of claims) {
    // Step 1: Gather evidence from DuckDuckGo
    const evidence = await gatherEvidence(claim);
    const evidenceSnippets = evidence.map((e) => e.snippet).join(" | ");
    const evidenceSources = evidence.map((e) => e.source);

    // Step 2: Heuristic verdict (always computed as baseline)
    const heuristic = heuristicVerdict(claim, evidence);

    // Step 3: Try Claude if API key is available
    if (ANTHROPIC_API_KEY) {
      try {
        const claude = await claudeVerdict(claim, evidenceSnippets);
        if (claude) {
          anthropicUsed = true;
          results.push({
            claim,
            verdict: claude.verdict,
            confidence: claude.confidence,
            sources: evidenceSources.slice(0, 5),
            reasoning: claude.reasoning,
          });
          continue;
        }
      } catch (err: any) {
        // Claude timed out — use heuristic with flag
        if (err?.isTimeout) {
          anthropicFallbackReason = "timeout";
        } else {
          anthropicFallbackReason = "api_error";
        }
      }
    }

    // Use heuristic result (either no API key, or Claude failed)
    results.push({
      claim,
      verdict: heuristic.verdict,
      confidence: heuristic.confidence,
      sources: heuristic.sources.slice(0, 5),
      reasoning: heuristic.reasoning,
    });
  }

  // Step 4: Compute overall reliability
  // overallReliability = average confidence of SUPPORTED claims only
  const supportedClaims = results.filter((r) => r.verdict === "SUPPORTED");
  const overallReliability =
    supportedClaims.length > 0
      ? Math.round(
          (supportedClaims.reduce((sum, r) => sum + r.confidence, 0) /
            supportedClaims.length) *
            100
        ) / 100
      : 0;

  const processingMs = Math.round(performance.now() - startTime);

  const result: VerificationResult = {
    claims: results,
    overallReliability,
    processedAt: new Date().toISOString(),
    processingMs,
  };

  // Attach Anthropic metadata if relevant
  if (ANTHROPIC_API_KEY) {
    result.anthropicUsed = anthropicUsed;
    if (anthropicFallbackReason) {
      result.anthropicFallbackReason = anthropicFallbackReason;
    }
  }

  // Include context if provided
  if (context) {
    void context; // Context is noted but doesn't change the verification flow
  }

  return result;
}
