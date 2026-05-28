import { describe, expect, it } from "vitest";
import { extractSteamAppId, normalizeGamerPowerGiveaway } from "../src/fetchers/gamerPowerFetcher";

describe("normalizeGamerPowerGiveaway", () => {
  it("normalizes active Steam game giveaways as free to keep items", () => {
    const items = normalizeGamerPowerGiveaway(
      {
        id: 3654,
        title: "Bunny Guys! (Steam) Giveaway",
        image: "https://www.gamerpower.com/offers/example.jpg",
        open_giveaway_url: "https://www.gamerpower.com/open/bunny-guys-steam-giveaway",
        published_date: "2026-05-22 13:20:03",
        type: "Game",
        platforms: "PC, Steam",
        end_date: "2026-05-29 23:59:00",
        status: "Active",
        gamerpower_url: "https://www.gamerpower.com/bunny-guys-steam-giveaway"
      },
      "https://store.steampowered.com/app/123456/Bunny_Guys/"
    );

    expect(items).toEqual([
      {
        appid: 123456,
        title: "Bunny Guys!",
        type: "free_to_keep",
        storeUrl: "https://store.steampowered.com/app/123456/Bunny_Guys/",
        sourceUrl: "https://www.gamerpower.com/bunny-guys-steam-giveaway",
        imageUrl: "https://www.gamerpower.com/offers/example.jpg",
        startAt: "2026-05-22T13:20:03.000Z",
        endAt: "2026-05-29T23:59:00.000Z",
        source: "gamerpower"
      }
    ]);
  });

  it("ignores inactive giveaways and non-Steam platforms", () => {
    expect(
      normalizeGamerPowerGiveaway({
        id: 1,
        title: "Example",
        open_giveaway_url: "https://example.com",
        type: "Game",
        platforms: "Epic Games Store",
        end_date: "2026-05-29 23:59:00",
        status: "Active",
        gamerpower_url: "https://example.com"
      })
    ).toEqual([]);
  });

  it("extracts Steam appids from store URLs", () => {
    expect(extractSteamAppId("https://store.steampowered.com/app/123456/Example/")).toBe(123456);
    expect(extractSteamAppId("https://example.com/open/foo")).toBeUndefined();
  });
});
