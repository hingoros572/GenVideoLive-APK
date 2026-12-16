/**
 * Gen Video Live Match defaults.
 * One active match per participating live room.
 * Audience viewers are separate from creator video seats.
 */
export const MATCH_MODES = Object.freeze({
  ONE_VS_ONE: "1v1",
  TWO_VS_TWO: "2v2",
});

export const MATCH_START_COUNTDOWN_SECONDS = 3;
export const MATCH_DURATION_SECONDS = 5 * 60;
export const MATCH_CREATOR_SEATS = Object.freeze({
  "1v1": 2,
  "2v2": 4,
});
export const MATCH_LIKE_SCORE_STEP = 25;
export const MATCH_COIN_USD_RATE = 0.015;
export const CREATOR_GIFT_SHARE = 0.70;
export const PLATFORM_GIFT_SHARE = 0.30;

export function getMatchDurationLabel() {
  return "05:00";
}
