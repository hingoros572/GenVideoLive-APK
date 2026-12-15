// Gen Video Live coin economy defaults.
// These values are centralized for the wallet and live-gifting screens.
// Payment gateway fees, taxes, refunds, and creator cash-out conversion are NOT
// calculated here; those require verified server-side settlement rules.

export const COIN_ECONOMY = Object.freeze({
  currency: "PKR",
  platformSharePercent: 30,
  creatorSharePercent: 70,
  purchasePackages: Object.freeze([
    Object.freeze({ id: "coins_100", coins: 100, pricePkr: 420 }),
    Object.freeze({ id: "coins_500", coins: 500, pricePkr: 2000 }),
    Object.freeze({ id: "coins_1000", coins: 1000, pricePkr: 3900 }),
    Object.freeze({ id: "coins_5000", coins: 5000, pricePkr: 19000 }),
    Object.freeze({ id: "coins_10000", coins: 10000, pricePkr: 37000 }),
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

export const getCoinPackageSplit = (pricePkr) => ({
  platformPkr: Math.round((pricePkr * COIN_ECONOMY.platformSharePercent) / 100),
  creatorPkr: Math.round((pricePkr * COIN_ECONOMY.creatorSharePercent) / 100),
});
