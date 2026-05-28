import { describe, expect, it } from "vitest";
import { buildPromotionId } from "../src/services/giveawayService";

describe("buildPromotionId", () => {
  it("uses appid, startAt and endAt for dedupe", () => {
    expect(
      buildPromotionId({
        appid: 123456,
        startAt: "2026-05-27T00:00:00.000Z",
        endAt: "2026-05-30T17:00:00.000Z"
      })
    ).toBe("123456:2026-05-27T00:00:00.000Z:2026-05-30T17:00:00.000Z");
  });

  it("keeps the same game reusable for a future giveaway", () => {
    const first = buildPromotionId({ appid: 123456, endAt: "2026-05-30T17:00:00.000Z" });
    const second = buildPromotionId({ appid: 123456, endAt: "2026-08-30T17:00:00.000Z" });

    expect(first).not.toBe(second);
  });
});
