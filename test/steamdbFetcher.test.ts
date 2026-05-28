import { describe, expect, it } from "vitest";
import { parseSteamDbFreePromotions } from "../src/fetchers/steamdbFetcher";

describe("parseSteamDbFreePromotions", () => {
  it("parses current SteamDB card-like promotion markup", () => {
    const html = `
      <section>
        <a href="https://store.steampowered.com/app/123456">View Store</a>
        <h4><a href="/app/123456/">Bunny Guys!</a></h4>
        <p>Free to Keep</p>
        <p>Started: 22 May 2026 – 17:00:00 UTC</p>
        <p>Expires: 29 May 2026 – 17:00:00 UTC</p>
      </section>
      <section>
        <a href="https://store.steampowered.com/app/999999">View Store</a>
        <h4><a href="/app/999999/">Weekend Only</a></h4>
        <p>Play For Free</p>
        <p>Started: 22 May 2026 – 17:00:00 UTC</p>
        <p>Expires: 29 May 2026 – 17:00:00 UTC</p>
      </section>
    `;

    const items = parseSteamDbFreePromotions(html);

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      appid: 123456,
      title: "Bunny Guys!",
      type: "free_to_keep",
      startAt: "2026-05-22T17:00:00.000Z",
      endAt: "2026-05-29T17:00:00.000Z"
    });
    expect(items[1]).toMatchObject({
      appid: 999999,
      title: "Weekend Only",
      type: "free_weekend"
    });
  });
});
