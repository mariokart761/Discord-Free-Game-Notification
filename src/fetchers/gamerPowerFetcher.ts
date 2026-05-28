import type { GiveawaySourceItem } from "../types";
import { fetchWithRetry } from "../utils/retry";

const GAMERPOWER_STEAM_GAMES_URL = "https://www.gamerpower.com/api/giveaways?platform=steam&type=game";

type GamerPowerGiveaway = {
  id: number;
  title: string;
  image?: string;
  thumbnail?: string;
  description?: string;
  instructions?: string;
  open_giveaway_url: string;
  published_date?: string;
  type: string;
  platforms: string;
  end_date?: string;
  status: string;
  gamerpower_url: string;
};

export async function fetchGamerPowerSteamGiveaways(): Promise<GiveawaySourceItem[]> {
  const response = await fetchWithRetry(
    GAMERPOWER_STEAM_GAMES_URL,
    {
      headers: {
        accept: "application/json",
        "user-agent": "steam-free-discord-notifier/0.1"
      }
    },
    {
      attempts: 3,
      baseDelayMs: 800,
      timeoutMs: 10_000,
      retryStatuses: [429, 500, 502, 503, 504]
    }
  );

  if (response.status === 201) return [];
  if (!response.ok) {
    throw new Error(`GamerPower fetch failed: ${response.status}`);
  }

  const giveaways = (await response.json()) as GamerPowerGiveaway[];
  const normalized = await Promise.all(
    giveaways.map(async (giveaway) => {
      const resolvedStoreUrl = await resolveGamerPowerSteamStoreUrl(giveaway.open_giveaway_url).catch(() => undefined);
      return normalizeGamerPowerGiveaway(giveaway, resolvedStoreUrl);
    })
  );
  return normalized.flat();
}

export function normalizeGamerPowerGiveaway(
  giveaway: GamerPowerGiveaway,
  resolvedStoreUrl?: string
): GiveawaySourceItem[] {
  if (giveaway.status.toLowerCase() !== "active") return [];
  if (giveaway.type.toLowerCase() !== "game") return [];
  if (!giveaway.platforms.toLowerCase().includes("steam")) return [];
  if (!giveaway.end_date) return [];

  const endAt = parseGamerPowerDate(giveaway.end_date);
  if (!endAt) return [];

  const startAt = giveaway.published_date ? parseGamerPowerDate(giveaway.published_date) : undefined;
  const steamAppid = resolvedStoreUrl ? extractSteamAppId(resolvedStoreUrl) : undefined;

  const item: GiveawaySourceItem = {
    appid: steamAppid ?? -giveaway.id,
    title: cleanTitle(giveaway.title),
    type: "free_to_keep",
    storeUrl: resolvedStoreUrl ?? giveaway.open_giveaway_url,
    sourceUrl: giveaway.gamerpower_url,
    endAt,
    source: "gamerpower"
  };
  if (startAt) item.startAt = startAt;
  const imageUrl = giveaway.image ?? giveaway.thumbnail;
  if (imageUrl) item.imageUrl = imageUrl;

  return [item];
}

export async function resolveGamerPowerSteamStoreUrl(openGiveawayUrl: string): Promise<string | undefined> {
  let currentUrl = openGiveawayUrl;

  for (let redirectCount = 0; redirectCount < 5; redirectCount += 1) {
    const response = await fetchWithRetry(
      currentUrl,
      {
        redirect: "manual",
        headers: {
          "user-agent": "steam-free-discord-notifier/0.1"
        }
      },
      {
        attempts: 2,
        baseDelayMs: 500,
        timeoutMs: 8_000,
        retryStatuses: [429, 500, 502, 503, 504]
      }
    );

    const appid = extractSteamAppId(response.url);
    if (appid) return response.url;

    const location = response.headers.get("location");
    if (!location) return undefined;

    currentUrl = new URL(location, currentUrl).toString();
    if (extractSteamAppId(currentUrl)) return currentUrl;
  }

  return undefined;
}

export function extractSteamAppId(url: string): number | undefined {
  const match = url.match(/(?:store\.steampowered\.com)?\/app\/(\d+)/i);
  if (!match?.[1]) return undefined;
  return Number.parseInt(match[1], 10);
}

function parseGamerPowerDate(value: string): string | undefined {
  const parsed = new Date(`${value.replace(" ", "T")}Z`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

function cleanTitle(title: string): string {
  return title.replace(/\s*\(Steam\)\s*Giveaway\s*$/i, "").trim();
}
