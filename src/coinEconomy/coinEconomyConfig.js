// Gen Video Live coin economy defaults.
// USD is the source-of-truth currency for purchases and internal accounting.
// Local-currency display conversion and creator cash-out settlement are separate
// concerns and must use verified exchange rates and server-side settlement rules.
// Payment gateway fees, taxes, refunds, and cash-out conversion are not calculated here.

export const COIN_ECONOMY = Object.freeze({
  currency: "USD",
  platformSharePercent: 30,
  creatorSharePercent: 70,
  minPurchaseUsd: 1.5,
  maxPurchaseUsd: 1000,
  // Custom purchases may be selected up to maxPurchaseUsd.
  // Keep the established rate: 100 Coins = $1.50. Floor fractional Coins
  // so the app never credits more Coins than the paid USD amount supports.
  coinsPerUsd: 100 / 1.5,
  purchasePackages: Object.freeze([
    Object.freeze({ id: "coins_100", coins: 100, priceUsd: 1.5 }),
    Object.freeze({ id: "coins_500", coins: 500, priceUsd: 7.5 }),
    Object.freeze({ id: "coins_1000", coins: 1000, priceUsd: 15 }),
    Object.freeze({ id: "coins_5000", coins: 5000, priceUsd: 75 }),
    Object.freeze({ id: "coins_10000", coins: 10000, priceUsd: 150 }),
  ]),
  gifts: Object.freeze([
    Object.freeze({ id: "king_vip", name: "King VIP", emoji: "👑", coins: 12000 }),
    Object.freeze({ id: "castle", name: "Castle", emoji: "🏰", coins: 6000 }),
    Object.freeze({ id: "rocket", name: "Rocket", emoji: "🚀", coins: 1200 }),
    Object.freeze({ id: "car", name: "Car", emoji: "🚗", coins: 600 }),
    Object.freeze({ id: "crown", name: "Crown", emoji: "👑", coins: 300 }),
    Object.freeze({ id: "bunny", name: "Bunny", emoji: "🐰", coins: 150 }),
    Object.freeze({ id: "heart", name: "Heart", emoji: "❤️", coins: 100 }),
    Object.freeze({ id: "rose", name: "Rose", emoji: "🌹", coins: 50 }),
    Object.freeze({ id: "dove", name: "Dove", emoji: "🕊️", coins: 30 }),
    Object.freeze({ id: "megaphone", name: "Megaphone", emoji: "📢", coins: 20 }),
    Object.freeze({ id: "diamond", name: "Diamond", emoji: "💎", coins: 10 }),
    Object.freeze({ id: "lion_premium", name: "Lion Premium", emoji: "🦁", coins: 99999 }),
  ]),
});

export const getCoinsForPurchaseUsd = (priceUsd) => {
  const amount = Number(priceUsd);
  if (!Number.isFinite(amount) || amount < COIN_ECONOMY.minPurchaseUsd || amount > COIN_ECONOMY.maxPurchaseUsd) {
    throw new RangeError("Coin purchase must be between the configured USD minimum and maximum.");
  }
  return Math.floor(amount * COIN_ECONOMY.coinsPerUsd);
};

export const getCoinPackageSplit = (priceUsd) => ({
  platformUsd: Math.round(priceUsd * COIN_ECONOMY.platformSharePercent) / 100,
  creatorUsd: Math.round(priceUsd * COIN_ECONOMY.creatorSharePercent) / 100,
});
