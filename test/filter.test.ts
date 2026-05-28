import { describe, expect, it } from "vitest";
import { shouldNotify } from "../src/services/giveawayService";
import type { GiveawaySourceItem } from "../src/types";

const baseItem: GiveawaySourceItem = {
  appid: 1,
  title: "Example",
  type: "free_to_keep",
  storeUrl: "https://store.steampowered.com/app/1",
  sourceUrl: "https://steamdb.info/upcoming/free/",
  endAt: "2026-05-30T17:00:00.000Z",
  source: "steamdb"
};

describe("shouldNotify", () => {
  it("allows active free to keep promotions", () => {
    expect(shouldNotify(baseItem, new Date("2026-05-27T00:00:00.000Z"))).toBe(true);
  });

  it.each(["free_weekend", "free_to_play", "demo", "unknown"] as const)(
    "blocks %s promotions",
    (type) => {
      expect(shouldNotify({ ...baseItem, type }, new Date("2026-05-27T00:00:00.000Z"))).toBe(false);
    }
  );

  it("blocks expired promotions", () => {
    expect(shouldNotify(baseItem, new Date("2026-06-01T00:00:00.000Z"))).toBe(false);
  });
});
