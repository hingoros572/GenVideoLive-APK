/**
 * Gen Video Live match scoring rules.
 * Score values are derived from match-session events; never trust client-supplied totals.
 * Gift earnings are calculations only and must not be credited without a verified payment ledger.
 */
export const MATCH_MODES = Object.freeze({
  ONE_VS_ONE: "1v1",
  TWO_VS_TWO: "2v2",
});

export const MATCH_COIN_USD_RATE = 0.015; // 100 coins = USD 1.50
export const CREATOR_GIFT_SHARE = 0.70;
export const PLATFORM_GIFT_SHARE = 0.30;

export function getLikeScore(likeCount) {
  const count = Math.max(0, Math.floor(Number(likeCount) || 0));
  return Math.floor(count / 25);
}

export function getGiftScore(giftCoinValue) {
  return Math.max(0, Math.floor(Number(giftCoinValue) || 0));
}

export function getCreatorGiftEarningUsd(giftCoinValue) {
  const coins = getGiftScore(giftCoinValue);
  return Number((coins * MATCH_COIN_USD_RATE * CREATOR_GIFT_SHARE).toFixed(2));
}

export function getPlatformGiftShareUsd(giftCoinValue) {
  const coins = getGiftScore(giftCoinValue);
  return Number((coins * MATCH_COIN_USD_RATE * PLATFORM_GIFT_SHARE).toFixed(2));
}

/**
 * Build an individual creator score from server-verified match-session counters.
 * likes and giftCoins must be scoped to this creator and this match session.
 */
export function getCreatorMatchScore({ likes = 0, giftCoins = 0 } = {}) {
  return getLikeScore(likes) + getGiftScore(giftCoins);
}

/** Team score is the sum of the two individually scored creators. */
export function getTeamMatchScore(creators = []) {
  return creators.reduce((sum, creator) => sum + getCreatorMatchScore(creator), 0);
}
