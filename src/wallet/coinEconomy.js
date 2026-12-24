// Approved Gen Video Live coin economy. USD is the internal accounting base.
export const COIN_ECONOMY = Object.freeze({
  currency: "USD",
  coinUnitUsd: 0.015,
  platformSharePercent: 30,
  creatorSharePercent: 70,
  minPurchaseUsd: 1.5,
  maxPurchaseUsd: 1000,
  purchasePackages: Object.freeze([
    Object.freeze({id:"coins_100",coins:100,priceUsd:1.5}),
    Object.freeze({id:"coins_500",coins:500,priceUsd:7.5}),
    Object.freeze({id:"coins_1000",coins:1000,priceUsd:15}),
    Object.freeze({id:"coins_5000",coins:5000,priceUsd:75}),
    Object.freeze({id:"coins_10000",coins:10000,priceUsd:150})
  ]),
  giftShares(coins) {
    const grossUsd=Math.round(Number(coins)*this.coinUnitUsd*100)/100;
    const creatorUsd=Math.round(grossUsd*this.creatorSharePercent)/100;
    return Object.freeze({grossUsd,creatorUsd,platformUsd:Math.round((grossUsd-creatorUsd)*100)/100});
  }
});
