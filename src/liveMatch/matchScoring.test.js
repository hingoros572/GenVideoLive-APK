import {
  getLikeScore,
  getGiftScore,
  getCreatorGiftEarningUsd,
  getPlatformGiftShareUsd,
  getTeamMatchScore,
} from "./matchScoring";

describe("Gen Video Live match scoring", () => {
  test.each([[0,0],[24,0],[25,1],[50,2],[75,3],[100,4],[126,5]])(
    "%i likes gives %i points", (likes, expected) => {
      expect(getLikeScore(likes)).toBe(expected);
    }
  );

  test("gift score equals coin value", () => {
    expect(getGiftScore(10)).toBe(10);
  });

  test("gift USD share uses 70/30 split at 1.5 cents per coin", () => {
    expect(getCreatorGiftEarningUsd(1000)).toBe(10.5);
    expect(getPlatformGiftShareUsd(1000)).toBe(4.5);
  });

  test("2v2 team score is the sum of individual creator scores", () => {
    expect(getTeamMatchScore([
      { likes: 50, giftCoins: 10 },
      { likes: 25, giftCoins: 5 },
    ])).toBe(12);
  });
});
