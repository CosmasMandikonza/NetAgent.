import axios from "axios";

// ─── Types ──────────────────────────────────────────────────────────────────

export interface ExtractionResultItem {
  title: string;
  snippet: string;
  source: string;
  relevanceScore: number;
}

export interface ExtractionResult {
  query: string;
  results: ExtractionResultItem[];
  extractedAt: string;
  processingMs: number;
}

// ─── TF Relevance Scoring ──────────────────────────────────────────────────

/**
 * Computes a simple term-frequency relevance score for the query terms
 * found within the snippet. Returns a value between 0.0 and 1.0.
 *
 * Algorithm:
 * 1. Tokenize both query and snippet into lowercase word sets
 * 2. Count how many query terms appear in the snippet
 * 3. Normalize by total number of query terms
 * 4. Apply a boost based on how many of the snippet words are query terms
 *    (to prefer shorter, more focused snippets over long ones with a single match)
 */
function computeRelevanceScore(query: string, snippet: string): number {
  if (!query || !snippet) return 0.0;

  const queryTerms = query
    .toLowerCase()
    .split(/[\s\-_,.;:!?()[\]{}"'\/\\]+/)
    .filter((t) => t.length > 1);

  if (queryTerms.length === 0) return 0.0;

  const snippetLower = snippet.toLowerCase();
  let matchCount = 0;

  for (const term of queryTerms) {
    if (snippetLower.includes(term)) {
      matchCount++;
    }
  }

  // Base score: fraction of query terms found
  const baseScore = matchCount / queryTerms.length;

  // Density boost: ratio of matched terms to snippet length
  const snippetWords = snippetLower.split(/\s+/).filter((w) => w.length > 0).length;
  const densityBoost = snippetWords > 0 ? Math.min(1.0, (matchCount * 2) / snippetWords) : 0;

  // Combine: base score weighted 70%, density weighted 30%
  const combined = baseScore * 0.7 + densityBoost * 0.3;

  // Clamp to [0.0, 1.0] and round to 2 decimal places
  return Math.round(Math.min(1.0, Math.max(0.0, combined)) * 100) / 100;
}

// ─── DuckDuckGo Instant Answer API ─────────────────────────────────────────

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

/**
 * Fetches results from the DuckDuckGo Instant Answer API.
 * No API key is required for this endpoint.
 *
 * Returns up to `maxResults` items parsed from AbstractText and RelatedTopics.
 */
async function fetchDuckDuckGo(
  query: string,
  maxResults: number
): Promise<ExtractionResultItem[]> {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1`;

  const response = await axios.get<DuckDuckGoResponse>(url, {
    timeout: 10000,
    headers: {
      "User-Agent": "NetAgent-DataExtract/1.0 (compatible; bot; +https://netagent.dev)",
      Accept: "application/json",
    },
    validateStatus: (status) => status < 500, // Don't throw on 4xx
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
  const results: ExtractionResultItem[] = [];

  // Primary abstract result
  if (data.AbstractText) {
    results.push({
      title: data.AbstractTitle || data.Heading || "DuckDuckGo Abstract",
      snippet: data.AbstractText,
      source: data.AbstractURL || "https://duckduckgo.com",
      relevanceScore: computeRelevanceScore(query, data.AbstractText),
    });
  }

  // Related topics (flatten any nested topics)
  if (data.RelatedTopics) {
    for (const topic of data.RelatedTopics) {
      if (results.length >= maxResults) break;

      // Nested topics (category groupings)
      if (topic.Topics && Array.isArray(topic.Topics)) {
        for (const subTopic of topic.Topics) {
          if (results.length >= maxResults) break;
          if (subTopic.Text) {
            results.push({
              title: subTopic.Name || extractTitleFromText(subTopic.Text),
              snippet: subTopic.Text,
              source: subTopic.FirstURL || "https://duckduckgo.com",
              relevanceScore: computeRelevanceScore(query, subTopic.Text),
            });
          }
        }
      } else if (topic.Text) {
        results.push({
          title: topic.Name || extractTitleFromText(topic.Text),
          snippet: topic.Text,
          source: topic.FirstURL || "https://duckduckgo.com",
          relevanceScore: computeRelevanceScore(query, topic.Text),
        });
      }
    }
  }

  return results;
}

/**
 * Extracts a short title from a DuckDuckGo text result.
 * The text often starts with the topic name followed by " - ".
 */
function extractTitleFromText(text: string): string {
  const dashIndex = text.indexOf(" - ");
  if (dashIndex > 0 && dashIndex < 80) {
    return text.substring(0, dashIndex);
  }
  // Fallback: first 60 chars
  return text.length > 60 ? text.substring(0, 57) + "..." : text;
}

// ─── Brave Web Search API (optional fallback) ──────────────────────────────

interface BraveSearchResult {
  title?: string;
  description?: string;
  url?: string;
}

interface BraveSearchResponse {
  web?: {
    results?: BraveSearchResult[];
  };
}

/**
 * Fetches results from the Brave Search API as a fallback.
 * Requires the BRAVE_API_KEY environment variable to be set.
 * If not set, this function returns an empty array without error.
 */
async function fetchBraveSearch(
  query: string,
  maxResults: number
): Promise<ExtractionResultItem[]> {
  const apiKey = process.env.BRAVE_API_KEY;
  if (!apiKey) {
    console.info("BRAVE_API_KEY not set, skipping Brave Search fallback");
    return [];
  }

  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${maxResults}`;

  const response = await axios.get<BraveSearchResponse>(url, {
    timeout: 10000,
    headers: {
      "Accept-Encoding": "gzip",
      "X-Subscription-Token": apiKey,
    },
    validateStatus: (status) => status < 500,
  });

  if (response.status !== 200) {
    console.warn(`Brave Search returned status ${response.status}`);
    return [];
  }

  const data = response.data;
  const results: ExtractionResultItem[] = [];

  if (data.web?.results) {
    for (const item of data.web.results) {
      if (results.length >= maxResults) break;
      const snippet = item.description || "";
      if (snippet || item.title) {
        results.push({
          title: item.title || "Brave Search Result",
          snippet,
          source: item.url || "https://search.brave.com",
          relevanceScore: computeRelevanceScore(query, snippet),
        });
      }
    }
  }

  return results;
}

// ─── Retry with Exponential Backoff ────────────────────────────────────────

async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  maxRetries: number = 2,
  baseDelayMs: number = 500
): Promise<T> {
  let lastError: Error | undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));

      // Don't retry on 429 rate-limit errors — propagate immediately
      if ((err as any)?.statusCode === 429) {
        throw err;
      }

      if (attempt < maxRetries) {
        const delay = baseDelayMs * Math.pow(2, attempt);
        console.warn(
          `Attempt ${attempt + 1} failed: ${lastError.message}. Retrying in ${delay}ms...`
        );
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  throw lastError || new Error("All retry attempts failed");
}

// ─── Main Extraction Function ──────────────────────────────────────────────

/**
 * Performs a web data extraction for the given query.
 *
 * Primary source: DuckDuckGo Instant Answer API (no API key needed)
 * Fallback: Brave Web Search API (requires BRAVE_API_KEY env var)
 *
 * @param query - The search query string
 * @param options - Optional configuration: maxResults (default 5)
 * @returns ExtractionResult with matched items and metadata
 */
export async function extractData(
  query: string,
  options?: { maxResults?: number }
): Promise<ExtractionResult> {
  const maxResults = options?.maxResults || 5;
  const startTime = performance.now();

  // Decode any URL-encoded characters in the query
  const decodedQuery = decodeURIComponent(query);

  let results: ExtractionResultItem[] = [];
  let usedFallback = false;

  // Try DuckDuckGo first
  try {
    results = await retryWithBackoff(
      () => fetchDuckDuckGo(decodedQuery, maxResults),
      2,
      500
    );
  } catch (err) {
    // Check for rate limit
    if ((err as any)?.statusCode === 429) {
      // Propagate rate limit error
      throw Object.assign(new Error("DuckDuckGo rate limit exceeded"), {
        statusCode: 429,
      });
    }

    console.warn(
      `DuckDuckGo extraction failed: ${err instanceof Error ? err.message : String(err)}. Trying Brave fallback.`
    );
    usedFallback = true;
  }

  // If DuckDuckGo returned empty results, try Brave
  if (results.length === 0) {
    try {
      const braveResults = await retryWithBackoff(
        () => fetchBraveSearch(decodedQuery, maxResults),
        2,
        500
      );
      if (braveResults.length > 0) {
        results = braveResults;
        usedFallback = true;
      }
    } catch (err) {
      console.warn(
        `Brave Search fallback also failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  const processingMs = Math.round(performance.now() - startTime);

  return {
    query: decodedQuery,
    results,
    extractedAt: new Date().toISOString(),
    processingMs,
  };
}
