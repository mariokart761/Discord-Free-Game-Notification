import type { AppConfig } from "../config";
import type { SteamAppDetails } from "../types";
import { fetchWithRetry } from "../utils/retry";

type SteamAppDetailsResponse = Record<
  string,
  {
    success: boolean;
    data?: {
      name?: string;
      header_image?: string;
      developers?: string[];
      publishers?: string[];
      price_overview?: {
        initial_formatted?: string;
        final_formatted?: string;
      };
    };
  }
>;

export async function fetchSteamAppDetails(appid: number, config: AppConfig): Promise<SteamAppDetails | undefined> {
  const url = new URL("https://store.steampowered.com/api/appdetails");
  url.searchParams.set("appids", String(appid));
  url.searchParams.set("cc", config.steamRegion);
  url.searchParams.set("l", config.steamLanguage);

  const response = await fetchWithRetry(url, undefined, {
    attempts: 3,
    baseDelayMs: 600,
    timeoutMs: 10_000,
    retryStatuses: [429, 500, 502, 503, 504]
  });

  if (!response.ok) {
    throw new Error(`Steam appdetails failed: ${response.status}`);
  }

  const json = (await response.json()) as SteamAppDetailsResponse;
  const result = json[String(appid)];
  if (!result?.success || !result.data) return undefined;

  const details: SteamAppDetails = { appid };
  if (result.data.name) details.title = result.data.name;
  if (result.data.header_image) details.imageUrl = result.data.header_image;
  if (result.data.price_overview?.initial_formatted) {
    details.originalPrice = result.data.price_overview.initial_formatted;
  }
  if (result.data.price_overview?.final_formatted) {
    details.finalPrice = result.data.price_overview.final_formatted;
  }
  if (result.data.developers) details.developers = result.data.developers;
  if (result.data.publishers) details.publishers = result.data.publishers;

  return details;
}
