import type { SteamReviewSummary } from "../types";
import { fetchWithRetry } from "../utils/retry";

type SteamAppReviewsResponse = {
  success?: number;
  query_summary?: {
    total_reviews?: number;
    total_positive?: number;
    review_score_desc?: string;
  };
};

export async function fetchSteamReviewSummary(appid: number): Promise<SteamReviewSummary | undefined> {
  const url = new URL(`https://store.steampowered.com/appreviews/${appid}`);
  url.searchParams.set("json", "1");
  url.searchParams.set("language", "all");
  url.searchParams.set("purchase_type", "all");
  url.searchParams.set("num_per_page", "0");

  const response = await fetchWithRetry(url, undefined, {
    attempts: 3,
    baseDelayMs: 600,
    timeoutMs: 10_000,
    retryStatuses: [429, 500, 502, 503, 504]
  });

  if (!response.ok) {
    throw new Error(`Steam reviews failed: ${response.status}`);
  }

  const json = (await response.json()) as SteamAppReviewsResponse;
  const summary = json.query_summary;
  const totalReviews = summary?.total_reviews ?? 0;
  const totalPositive = summary?.total_positive ?? 0;
  if (!json.success || totalReviews <= 0) return undefined;

  const reviewSummary: SteamReviewSummary = {
    totalReviews,
    totalPositive,
    positiveRate: Math.round((totalPositive / totalReviews) * 100)
  };

  if (summary?.review_score_desc) {
    reviewSummary.scoreDescription = summary.review_score_desc;
  }

  return reviewSummary;
}
