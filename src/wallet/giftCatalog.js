// Single source of truth for approved Gen Video Live gift prices.
export const LIVE_GIFTS = Object.freeze([
  Object.freeze({ id:"diamond", emoji:"💎", name:"Diamond", coins:10, category:"Popular", color:"#43c8ff", effect:"sparkle" }),
  Object.freeze({ id:"megaphone", emoji:"📣", name:"Megaphone", coins:20, category:"Popular", color:"#ff9d42", effect:"wave" }),
  Object.freeze({ id:"bird", emoji:"🐦", name:"Bird", coins:30, category:"Popular", color:"#65d6a6", effect:"float" }),
  Object.freeze({ id:"rose", emoji:"🌹", name:"Rose", coins:50, category:"Popular", color:"#ff5d83", effect:"petals" }),
  Object.freeze({ id:"heart", emoji:"❤️", name:"Heart", coins:100, category:"Popular", color:"#ff416c", effect:"pulse" }),
  Object.freeze({ id:"bunny", emoji:"🐰", name:"Bunny", coins:150, category:"Popular", color:"#e9a8ff", effect:"bounce" }),
  Object.freeze({ id:"crown", emoji:"👑", name:"Crown", coins:300, category:"Premium", color:"#ffd34e", effect:"shine" }),
  Object.freeze({ id:"car", emoji:"🏎️", name:"Car", coins:600, category:"Premium", color:"#ff8a45", effect:"speed" }),
  Object.freeze({ id:"rocket", emoji:"🚀", name:"Rocket", coins:1200, category:"Premium", color:"#8b83ff", effect:"launch" }),
  Object.freeze({ id:"castle", emoji:"🏰", name:"Castle", coins:6000, category:"Premium", color:"#c7a6ff", effect:"glow" }),
  Object.freeze({ id:"king", emoji:"🤴", name:"King", coins:12000, category:"Premium", color:"#f6ca55", effect:"royal" }),
  Object.freeze({ id:"lion", emoji:"🦁", name:"Lion", coins:99999, category:"Luxury", color:"#ffb02e", effect:"legendary" })
]);
export const getLiveGiftById = id => LIVE_GIFTS.find(gift => gift.id === id) || null;
