const functions = require("firebase-functions/v1");
const admin = require("firebase-admin");
const { RoomServiceClient } = require("livekit-server-sdk");
const crypto = require("crypto");
const { google } = require("googleapis");

admin.initializeApp({
  databaseURL: process.env.FIREBASE_DATABASE_URL || "https://gen-video-live-default-rtdb.asia-southeast1.firebasedatabase.app"
});
const db = admin.database();
const REGION = "asia-southeast1";
const SERVER_TIME = admin.database.ServerValue.TIMESTAMP;
const LIVE_GIFTS = Object.freeze({
  "diamond":{name:"Diamond",coins:10},
  "megaphone":{name:"Megaphone",coins:20},
  "bird":{name:"Bird",coins:30},
  "rose":{name:"Rose",coins:50},
  "heart":{name:"Heart",coins:100},
  "bunny":{name:"Bunny",coins:150},
  "chocolate":{name:"Chocolate",coins:200},
  "coffee":{name:"Coffee",coins:250},
  "flower-bouquet":{name:"Flower Bouquet",coins:300},
  "teddy-bear":{name:"Teddy Bear",coins:350},
  "music-box":{name:"Music Box",coins:400},
  "gift-box":{name:"Gift Box",coins:450},
  "crown":{name:"Crown",coins:300},
  "car":{name:"Car",coins:600},
  "rocket":{name:"Rocket",coins:1200},
  "castle":{name:"Castle",coins:6000},
  "king":{name:"King",coins:12000},
  "dragon":{name:"Dragon",coins:15000},
  "super-bike":{name:"Super Bike",coins:18000},
  "yacht":{name:"Yacht",coins:20000},
  "private-jet":{name:"Private Jet",coins:25000},
  "phoenix":{name:"Phoenix",coins:30000},
  "royal-palace":{name:"Royal Palace",coins:40000},
  "galaxy":{name:"Galaxy",coins:50000},
  "lion":{name:"Lion",coins:99999},
  "golden-dragon":{name:"Golden Dragon",coins:120000},
  "diamond-throne":{name:"Diamond Throne",coins:150000},
  "luxury-yacht":{name:"Luxury Yacht",coins:180000},
  "golden-castle":{name:"Golden Castle",coins:200000},
  "royal-elephant":{name:"Royal Elephant",coins:250000},
  "super-aircraft":{name:"Super Aircraft",coins:300000},
  "golden-phoenix":{name:"Golden Phoenix",coins:350000},
  "royal-kingdom":{name:"Royal Kingdom",coins:400000},
  "galaxy-universe":{name:"Galaxy Universe",coins:500000},
  "billionaire-mansion":{name:"Billionaire Mansion",coins:750000},
  "ultimate-crown":{name:"Ultimate Crown",coins:999999}
});
const GIFT_LEVEL_TIERS = Object.freeze([
  {level:1,category:"Starter",minCoins:0},
  {level:2,category:"Bronze",minCoins:500},
  {level:3,category:"Silver",minCoins:2000},
  {level:4,category:"Gold",minCoins:10000},
  {level:5,category:"Platinum",minCoins:50000},
  {level:6,category:"Diamond",minCoins:250000},
  {level:7,category:"Royal",minCoins:1000000},
  {level:8,category:"Legend",minCoins:5000000}
]);
function getGiftLevelForCoins(totalCoins){
  const total=Math.max(0,Number(totalCoins)||0);
  let current=GIFT_LEVEL_TIERS[0],next=null;
  for(let i=0;i<GIFT_LEVEL_TIERS.length;i++){
    if(total>=GIFT_LEVEL_TIERS[i].minCoins)current=GIFT_LEVEL_TIERS[i];
    else {next=GIFT_LEVEL_TIERS[i];break;}
  }
  const progress=next?Math.max(0,Math.min(100,Math.round(((total-current.minCoins)/(next.minCoins-current.minCoins))*100))):100;
  return {level:current.level,category:current.category,totalCoins:total,xp:total,nextLevelCoins:next?next.minCoins:null,progressPercent:progress};
}
async function applyGiftLevel(uid,track,coins,requestId,giftId){
  const ref=db.ref("users/"+uid+"/giftLevels/"+track);
  const result=await ref.transaction(current=>{
    current=current||{totalCoins:0,totalGifts:0,processedRequests:{}};
    current.processedRequests=current.processedRequests||{};
    if(current.processedRequests[requestId])return;
    const totalCoins=Math.max(0,Number(current.totalCoins||0))+Number(coins||0);
    const level=getGiftLevelForCoins(totalCoins);
    current.totalCoins=totalCoins;
    current.xp=totalCoins;
    current.totalGifts=Math.max(0,Number(current.totalGifts||0))+1;
    current.level=level.level;
    current.category=level.category;
    current.nextLevelCoins=level.nextLevelCoins;
    current.progressPercent=level.progressPercent;
    current.processedRequests[requestId]={giftId,coins:Number(coins||0),createdAt:Date.now()};
    current.updatedAt=SERVER_TIME;
    return current;
  },undefined,false);
  if(!result.committed){
    const saved=result.snapshot&&result.snapshot.val()||{};
    if(!saved.processedRequests?.[requestId])throw new Error("Gift level update could not be committed.");
  }
  return result.snapshot&&result.snapshot.val()||{};
}
function fail(code,message){throw new functions.https.HttpsError(code,message);}
function requireUser(context){if(!context.auth)fail("unauthenticated","Login required.");return context.auth.uid;}
function requireAdmin(context){const uid=requireUser(context);if(context.auth.token.admin!==true)fail("permission-denied","Admin permission required.");return uid;}
function validKey(value){return typeof value==="string"&&/^[A-Za-z0-9_-]{12,100}$/.test(value);}
function validUsd(value){return typeof value==="number"&&Number.isFinite(value)&&value>0&&value<=1000000;}
function parseMetadata(value){try{return typeof value==="string"?JSON.parse(value||"{}"):(value||{});}catch(_){return {};}}
function emptyWallet(){return {coinsBalance:0,creatorEarnings:{availableUsd:0,lifetimeUsd:0,pendingUsd:0,pendingGiftCoins:0},transactions:{},withdrawals:{}};}

exports.createWalletForNewUser=functions.region(REGION).auth.user().onCreate(async user=>{
  const walletRef=db.ref("wallets/"+user.uid);
  await walletRef.transaction(current=>current||{...emptyWallet(),createdAt:SERVER_TIME,updatedAt:SERVER_TIME},undefined,false);
});

// Admin-only credits. Call only after an external payment/payout event has been verified.
exports.recordVerifiedWalletCredit=functions.region(REGION).https.onCall(async(data,context)=>{
  requireAdmin(context);
  const uid=String(data&&data.uid||"");
  const amountUsd=Number(data&&data.amountUsd);
  const idempotencyKey=data&&data.idempotencyKey;
  const reason=String(data&&data.reason||"Verified creator credit").slice(0,120);
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid)||!validUsd(amountUsd)||!validKey(idempotencyKey))fail("invalid-argument","Valid uid, positive amountUsd and idempotencyKey are required.");
  const walletRef=db.ref("wallets/"+uid);
  const result=await walletRef.transaction(wallet=>{
    wallet=wallet||emptyWallet();
    wallet.creatorEarnings=wallet.creatorEarnings||{};
    wallet.transactions=wallet.transactions||{};
    if(wallet.transactions[idempotencyKey])return;
    wallet.creatorEarnings.availableUsd=Number((Number(wallet.creatorEarnings.availableUsd||0)+amountUsd).toFixed(2));
    wallet.creatorEarnings.lifetimeUsd=Number((Number(wallet.creatorEarnings.lifetimeUsd||0)+amountUsd).toFixed(2));
    wallet.transactions[idempotencyKey]={type:"creator_credit",description:reason,amountUsd,status:"completed",idempotencyKey,createdAt:Date.now()};
    wallet.updatedAt=SERVER_TIME;
    return wallet;
  });
  if(!result.committed){
    const current=await walletRef.child("transactions/"+idempotencyKey).get();
    if(current.exists())return {success:true,duplicate:true};
    fail("aborted","Wallet credit could not be committed.");
  }
  return {success:true,duplicate:false};
});

// A gift can debit coins only after the server verifies that the sender is in the
// specified LiveKit room and that the room metadata identifies its active host.
exports.sendLiveGift=functions.runWith({secrets:["LIVEKIT_URL","LIVEKIT_API_KEY","LIVEKIT_API_SECRET"]}).region(REGION).https.onRequest(async(req,res)=>{
  res.set("Access-Control-Allow-Origin","*");
  res.set("Access-Control-Allow-Methods","POST, OPTIONS");
  res.set("Access-Control-Allow-Headers","Authorization, Content-Type");
  if(req.method==="OPTIONS")return res.status(204).send("");
  if(req.method!=="POST")return res.status(405).json({success:false,error:"Use POST."});
  try{
    const authHeader=String(req.get("Authorization")||"");
    const tokenMatch=authHeader.match(/^Bearer\s+(.+)$/i);
    if(!tokenMatch)return res.status(401).json({success:false,error:"Login required."});
    const decoded=await admin.auth().verifyIdToken(tokenMatch[1],true);
    const uid=decoded.uid;
    const body=typeof req.body==="string"?JSON.parse(req.body):(req.body||{});
    const roomName=String(body.roomName||"").trim();
    const giftId=String(body.giftId||"");
    const requestId=String(body.requestId||"");
    const gift=LIVE_GIFTS[giftId];
    if(!/^[A-Za-z0-9_-]{3,64}$/.test(roomName)||!gift||!validKey(requestId))return res.status(400).json({success:false,error:"Invalid live room, gift or request ID."});
    const livekitUrl=String(process.env.LIVEKIT_URL||"").trim();
    const livekitKey=String(process.env.LIVEKIT_API_KEY||"").trim();
    const livekitSecret=String(process.env.LIVEKIT_API_SECRET||"").trim();
    if(!livekitUrl||!livekitKey||!livekitSecret)return res.status(503).json({success:false,error:"Live gift server is not configured yet."});
    const hostUrl=livekitUrl.replace(/^wss:/i,"https:").replace(/^ws:/i,"http:");
    const service=new RoomServiceClient(hostUrl,livekitKey,livekitSecret);
    const rooms=await service.listRooms([roomName]);
    const room=rooms&&rooms[0];
    if(!room)return res.status(404).json({success:false,error:"This LIVE is no longer active."});
    const roomMetadata=parseMetadata(room.metadata);
    const creatorUid=String(roomMetadata.ownerUid||"");
    if(!creatorUid||creatorUid===uid)return res.status(403).json({success:false,error:"A creator's active LIVE is required."});
    const participants=await service.listParticipants(roomName);
    const activeHost=(participants||[]).some(p=>{
      const metadata=parseMetadata(p.metadata);
      return metadata.uid===creatorUid&&metadata.role==="host";
    });
    const activeSender=(participants||[]).some(p=>{
      const metadata=parseMetadata(p.metadata);
      return metadata.uid===uid&&metadata.role==="viewer";
    });
    if(!activeHost||!activeSender)return res.status(403).json({success:false,error:"Join the creator's active LIVE before sending a gift."});
    const walletsRef=db.ref("wallets");
    let transactionResult=await walletsRef.transaction(wallets=>{
      wallets=wallets||{};
      const sender={...emptyWallet(),...(wallets[uid]||{})};
      const creator={...emptyWallet(),...(wallets[creatorUid]||{})};
      sender.creatorEarnings={...emptyWallet().creatorEarnings,...(sender.creatorEarnings||{})};
      creator.creatorEarnings={...emptyWallet().creatorEarnings,...(creator.creatorEarnings||{})};
      sender.transactions=sender.transactions||{};
      creator.transactions=creator.transactions||{};
      if(sender.transactions[requestId])return;
      const balance=Math.max(0,Number(sender.coinsBalance||0));
      if(balance<gift.coins)return;
      sender.coinsBalance=balance-gift.coins;
      sender.transactions[requestId]={type:"live_gift_sent",giftId,giftName:gift.name,coins:gift.coins,creatorUid,roomName,status:"completed",createdAt:Date.now()};
      const grossUsd=Math.round(gift.coins*0.015*100)/100;
      const creatorUsd=Math.round(grossUsd*0.70*100)/100;
      const platformUsd=Math.round((grossUsd-creatorUsd)*100)/100;
      creator.creatorEarnings.pendingGiftCoins=Math.max(0,Number(creator.creatorEarnings.pendingGiftCoins||0))+gift.coins;
      creator.creatorEarnings.pendingUsd=Number((Number(creator.creatorEarnings.pendingUsd||0)+creatorUsd).toFixed(2));
      creator.transactions["gift_"+requestId]={type:"live_gift_received",giftId,giftName:gift.name,coins:gift.coins,grossUsd,creatorShareUsd:creatorUsd,platformShareUsd:platformUsd,senderUid:uid,status:"pending_settlement",createdAt:Date.now()};
      const platform=wallets.__platform__||{platformEarnings:{pendingUsd:0,lifetimeUsd:0},transactions:{}};
      platform.platformEarnings=platform.platformEarnings||{pendingUsd:0,lifetimeUsd:0};
      platform.transactions=platform.transactions||{};
      platform.platformEarnings.pendingUsd=Number((Number(platform.platformEarnings.pendingUsd||0)+platformUsd).toFixed(2));
      platform.transactions["gift_"+requestId]={type:"platform_gift_share",giftId,coins:gift.coins,grossUsd,creatorShareUsd:creatorUsd,platformShareUsd:platformUsd,creatorUid,senderUid:uid,status:"pending_settlement",createdAt:Date.now()};
      platform.updatedAt=SERVER_TIME;
      sender.updatedAt=SERVER_TIME;
      creator.updatedAt=SERVER_TIME;
      wallets[uid]=sender;
      wallets[creatorUid]=creator;
      wallets.__platform__=platform;
      return wallets;
    });
    // Keep sender and receiver progression independent. The request key makes retries idempotent.
    const [senderGiftLevel,receiverGiftLevel]=await Promise.all([
      applyGiftLevel(uid,"sender",gift.coins,requestId,giftId),
      applyGiftLevel(creatorUid,"receiver",gift.coins,requestId,giftId)
    ]);
    const finalWallets=transactionResult.snapshot&&transactionResult.snapshot.val()||{};
    const senderWallet=finalWallets[uid]||emptyWallet();
    if(!transactionResult.committed&&!senderWallet.transactions?.[requestId]){
      const balance=Number(senderWallet.coinsBalance||0);
      if(balance<gift.coins)return res.status(409).json({success:false,error:"Insufficient coins. Please add coins before sending this gift.",senderBalance:balance});
      return res.status(409).json({success:false,error:"Gift transaction could not be committed."});
    }
    return res.status(200).json({
      success:true,duplicate:!transactionResult.committed,
      receiptId:requestId,senderBalance:Number(senderWallet.coinsBalance||0),
      creatorGiftCoins:Number(finalWallets[creatorUid]?.creatorEarnings?.pendingGiftCoins||0),
      creatorPendingUsd:Number(finalWallets[creatorUid]?.creatorEarnings?.pendingUsd||0),
      gift:{id:giftId,name:gift.name,coins:gift.coins}
    });
  }catch(error){
    console.error("sendLiveGift error:",error);
    return res.status(500).json({success:false,error:"Secure gift transaction failed. No gift was charged unless the wallet transaction committed."});
  }
});


const GOOGLE_PLAY_PRODUCTS = Object.freeze({
  coins_100:{coins:100}, coins_500:{coins:500}, coins_1000:{coins:1000},
  coins_5000:{coins:5000}, coins_10000:{coins:10000}
});
const ANDROID_PACKAGE_NAME = "com.genvideolive.app";

exports.verifyGooglePlayPurchase=functions.runWith({secrets:["GOOGLE_PLAY_SERVICE_ACCOUNT_JSON"]}).region(REGION).https.onRequest(async(req,res)=>{
  res.set("Access-Control-Allow-Origin","*");
  res.set("Access-Control-Allow-Methods","POST, OPTIONS");
  res.set("Access-Control-Allow-Headers","Authorization, Content-Type");
  if(req.method==="OPTIONS")return res.status(204).send("");
  if(req.method!=="POST")return res.status(405).json({success:false,error:"Use POST."});
  try{
    const authHeader=String(req.get("Authorization")||"");
    const tokenMatch=authHeader.match(/^Bearer\s+(.+)$/i);
    if(!tokenMatch)return res.status(401).json({success:false,error:"Login required."});
    const decoded=await admin.auth().verifyIdToken(tokenMatch[1],true);
    const uid=decoded.uid;
    const body=typeof req.body==="string"?JSON.parse(req.body):(req.body||{});
    const productId=String(body.productId||"");
    const purchaseToken=String(body.purchaseToken||"");
    const product=GOOGLE_PLAY_PRODUCTS[productId];
    if(!product||purchaseToken.length<20||purchaseToken.length>4096)return res.status(400).json({success:false,error:"Invalid Google Play product or purchase token."});
    if(!process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON)return res.status(503).json({success:false,error:"Google Play verification service is not configured yet."});
    const credentials=JSON.parse(process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON);
    const auth=new google.auth.GoogleAuth({credentials,scopes:["https://www.googleapis.com/auth/androidpublisher"]});
    const publisher=google.androidpublisher({version:"v3",auth});
    const verified=await publisher.purchases.products.get({packageName:ANDROID_PACKAGE_NAME,productId,token:purchaseToken});
    const purchase=verified.data||{};
    if(Number(purchase.purchaseState)!==0)return res.status(409).json({success:false,error:"Google Play purchase is not in completed state."});
    const receiptHash=crypto.createHash("sha256").update(purchaseToken).digest("hex");
    const purchaseKey="gp_"+receiptHash;
    const receiptRef=db.ref("googlePlayPurchaseReceipts/"+receiptHash);
    const claim=await receiptRef.transaction(current=>{
      if(!current)return {uid,productId,coins:product.coins,status:"pending",orderId:String(purchase.orderId||""),purchaseTimeMillis:Number(purchase.purchaseTimeMillis||0),createdAt:Date.now()};
      if(current.uid!==uid||current.productId!==productId)return;
      if(current.status==="completed")return;
      return {...current,status:"pending"};
    });
    const existingReceipt=claim.snapshot&&claim.snapshot.val()||{};
    if(!claim.committed&&existingReceipt.uid!==uid)return res.status(409).json({success:false,error:"This purchase token has already been associated with another account."});
    if(existingReceipt.uid===uid&&existingReceipt.status==="completed"){
      const currentWallet=(await db.ref("wallets/"+uid).get()).val()||emptyWallet();
      return res.status(200).json({success:true,duplicate:true,coinsAdded:0,coinsBalance:Number(currentWallet.coinsBalance||0)});
    }
    const walletRef=db.ref("wallets/"+uid);
    const walletResult=await walletRef.transaction(wallet=>{
      wallet=wallet||emptyWallet();
      wallet.transactions=wallet.transactions||{};
      if(wallet.transactions[purchaseKey])return;
      wallet.coinsBalance=Math.max(0,Number(wallet.coinsBalance||0))+product.coins;
      wallet.transactions[purchaseKey]={type:"google_play_coin_purchase",productId,coins:product.coins,orderId:String(purchase.orderId||""),purchaseTokenHash:receiptHash,status:"completed",createdAt:Date.now()};
      wallet.updatedAt=SERVER_TIME;
      return wallet;
    });
    const finalWallet=walletResult.snapshot&&walletResult.snapshot.val()||{};
    if(!walletResult.committed&&!finalWallet.transactions?.[purchaseKey]){
      return res.status(409).json({success:false,error:"Wallet credit could not be committed. The purchase remains pending verification."});
    }
    await receiptRef.update({status:"completed",completedAt:Date.now()});
    return res.status(200).json({success:true,duplicate:!walletResult.committed,coinsAdded:walletResult.committed?product.coins:0,coinsBalance:Number(finalWallet.coinsBalance||0),productId});
  }catch(error){
    console.error("Google Play purchase verification error:",error);
    return res.status(500).json({success:false,error:"Google Play purchase verification failed. Do not retry payment; reopen the app and retry verification."});
  }
});

exports.requestWalletWithdrawal=functions.region(REGION).https.onCall(async(data,context)=>{
  const uid=requireUser(context);
  const amountUsd=Number(data&&data.amountUsd);
  const method=String(data&&data.method||"");
  const idempotencyKey=data&&data.idempotencyKey;
  if(!validUsd(amountUsd)||!validKey(idempotencyKey)||!["Payoneer","Bank"].includes(method))fail("invalid-argument","Valid amount, payout method and idempotency key are required.");
  const min=Number(process.env.MIN_WITHDRAWAL_USD);
  if(!Number.isFinite(min)||min<=0)fail("failed-precondition","Withdrawal minimum has not been configured by the administrator.");
  if(amountUsd<min)fail("failed-precondition","Amount is below the configured minimum withdrawal.");
  const payout=(await db.ref("walletPayoutAccounts/"+uid+"/"+method).get()).val();
  if(!payout||payout.verified!==true||payout.enabled!==true)fail("failed-precondition","A verified and enabled payout account is required before requesting withdrawal.");
  const walletRef=db.ref("wallets/"+uid);
  const existing=await walletRef.child("withdrawals/"+idempotencyKey).get();
  if(existing.exists())return {success:true,duplicate:true,withdrawalId:idempotencyKey};
  const now=Date.now();
  const result=await walletRef.transaction(wallet=>{
    if(!wallet||!wallet.creatorEarnings)return;
    wallet.creatorEarnings.availableUsd=Number(wallet.creatorEarnings.availableUsd||0);
    if(wallet.creatorEarnings.availableUsd<amountUsd)return;
    wallet.withdrawals=wallet.withdrawals||{};
    wallet.transactions=wallet.transactions||{};
    if(wallet.withdrawals[idempotencyKey])return;
    wallet.creatorEarnings.availableUsd=Number((wallet.creatorEarnings.availableUsd-amountUsd).toFixed(2));
    wallet.withdrawals[idempotencyKey]={amountUsd,method,status:"pending_review",createdAt:now,payoutAccountRef:method};
    wallet.transactions[idempotencyKey]={type:"withdrawal_request",description:"Withdrawal requested",amountUsd:-amountUsd,status:"pending_review",createdAt:now};
    wallet.updatedAt=SERVER_TIME;
    return wallet;
  });
  if(!result.committed)fail("failed-precondition","Insufficient available balance or wallet record missing.");
  return {success:true,duplicate:false,withdrawalId:idempotencyKey};
});

exports.reviewWalletWithdrawal=functions.region(REGION).https.onCall(async(data,context)=>{
  requireAdmin(context);
  const uid=String(data&&data.uid||"");
  const withdrawalId=String(data&&data.withdrawalId||"");
  const nextStatus=String(data&&data.status||"");
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid)||!validKey(withdrawalId)||!["approved","rejected","paid"].includes(nextStatus))fail("invalid-argument","Valid uid, withdrawalId and status are required.");
  const walletRef=db.ref("wallets/"+uid);
  const result=await walletRef.transaction(wallet=>{
    const item=wallet&&wallet.withdrawals&&wallet.withdrawals[withdrawalId];
    if(!item)return;
    const allowed=nextStatus==="paid"?item.status==="approved":item.status==="pending_review";
    if(!allowed)return;
    item.status=nextStatus;
    item.reviewedAt=Date.now();
    wallet.transactions=wallet.transactions||{};
    const tx=wallet.transactions[withdrawalId];
    if(tx)tx.status=nextStatus;
    if(nextStatus==="rejected"){
      wallet.creatorEarnings=wallet.creatorEarnings||{};
      wallet.creatorEarnings.availableUsd=Number((Number(wallet.creatorEarnings.availableUsd||0)+Number(item.amountUsd||0)).toFixed(2));
      wallet.transactions["refund_"+withdrawalId]={type:"withdrawal_refund",description:"Withdrawal rejected and refunded",amountUsd:Number(item.amountUsd||0),status:"completed",createdAt:Date.now()};
    }
    wallet.updatedAt=SERVER_TIME;
    return wallet;
  });
  if(!result.committed)fail("failed-precondition","Withdrawal is missing or has already been reviewed.");
  return {success:true,status:nextStatus};
});


// Creator DNA: all progression writes are server-authoritative. Client writes to
// /creatorDNA and /creatorDnaCollaborations are denied by the RTDB rules.
const CREATOR_DNA_LEVELS = [
  {level:1,name:"Spark",minXp:0},{level:2,name:"Pulse",minXp:100},
  {level:3,name:"Orbit",minXp:300},{level:4,name:"Nova",minXp:700},
  {level:5,name:"Supernova",minXp:1500},{level:6,name:"Cosmic Icon",minXp:3000}
];
const CREATOR_DNA_ACHIEVEMENTS = {
  first_publish:{title:"First Signal",xp:25},
  five_publishes:{title:"Rising Creator",xp:50},
  first_collab:{title:"Connected DNA",xp:50},
  ten_collabs:{title:"Creative Network",xp:150},
  community_100:{title:"Community Signal",xp:100},
  community_1000:{title:"Creator Beacon",xp:300}
};
function creatorDnaIdentity(uid){
  const hash=(value,seed)=>{let h=seed>>>0;for(let i=0;i<value.length;i++){h^=value.charCodeAt(i);h=Math.imul(h,0x01000193);}return(h>>>0).toString(16).padStart(8,"0");};
  const seed=hash(uid,0x27d4eb2d);
  const palettes=[
    {name:"Solar Crown",primary:"#e7b94b",secondary:"#ff315f",accent:"#ff4fc8"},
    {name:"Neon Pulse",primary:"#38d996",secondary:"#25f4ee",accent:"#7b61ff"},
    {name:"Royal Flame",primary:"#ff4fc8",secondary:"#ff315f",accent:"#e7b94b"},
    {name:"Ocean Signal",primary:"#25f4ee",secondary:"#477bff",accent:"#38d996"},
    {name:"Violet Orbit",primary:"#a78bfa",secondary:"#ff4fc8",accent:"#25f4ee"}
  ];
  const n=parseInt(seed,16)>>>0;
  return {
    schemaVersion:1,
    dnaId:"GVDNA-"+hash(uid,0x811c9dc5)+hash(uid,0x9e3779b9).toUpperCase(),
    ownerUid:uid,
    createdAt:Date.now(),updatedAt:Date.now(),
    identity:{avatarSeed:seed,signatureSeed:hash(uid,0x165667b1),pattern:n%8,palette:palettes[n%palettes.length]},
    evolution:{xp:0,level:1,stage:"Spark",totalPublishedVideos:0,collaborations:0},
    privacy:{showDnaBadge:true,showEvolution:true},
    signature:{enabled:false,styleVersion:1}
  };
}
function creatorDnaLevel(xp){
  let current=CREATOR_DNA_LEVELS[0],next=null;
  for(const level of CREATOR_DNA_LEVELS){if(xp>=level.minXp)current=level;else{next=level;break;}}
  return {xp,level:current.level,stage:current.name,nextLevel:next?next.level:null,xpForNextLevel:next?next.minXp:null,progress:next?Math.min(1,(xp-current.minXp)/(next.minXp-current.minXp)):1};
}
async function ensureCreatorDna(uid){
  const ref=db.ref("creatorDNA/"+uid);
  const result=await ref.transaction(current=>current||creatorDnaIdentity(uid),undefined,false);
  const record=result.snapshot.val();
  if(!record||!record.dnaId)throw new functions.https.HttpsError("internal","Creator DNA could not be initialized.");
  return record;
}
async function awardCreatorDnaAchievement(uid,achievementId,eventKey,extra={}){
  const definition=CREATOR_DNA_ACHIEVEMENTS[achievementId];
  if(!definition)throw new functions.https.HttpsError("invalid-argument","Unknown Creator DNA achievement.");
  const dnaRef=db.ref("creatorDNA/"+uid);
  let awarded=false;
  const result=await dnaRef.transaction(record=>{
    if(!record)return;
    record.evolution=record.evolution||{xp:0};
    record.achievements=record.achievements||{};
    record.processedEvents=record.processedEvents||{};
    if(record.achievements[achievementId]||record.processedEvents[eventKey])return;
    const xp=Math.max(0,Number(record.evolution.xp)||0)+definition.xp;
    record.evolution={...record.evolution,...creatorDnaLevel(xp)};
    record.achievements[achievementId]={title:definition.title,xp:definition.xp,unlockedAt:Date.now(),...extra};
    record.processedEvents[eventKey]=true;
    record.updatedAt=Date.now();
    awarded=true;
    return record;
  },undefined,false);
  return {awarded,record:result.snapshot.val()};
}
exports.creatorDnaGetOrCreate=functions.region(REGION).https.onCall(async(data,context)=>{
  const uid=requireUser(context);
  await ensureCreatorDna(uid);
  const followerRows=(await db.ref("followers/"+uid).get()).val()||{};
  const followerCount=Object.keys(followerRows).length;
  if(followerCount>=100)await awardCreatorDnaAchievement(uid,"community_100","followers-milestone:100");
  if(followerCount>=1000)await awardCreatorDnaAchievement(uid,"community_1000","followers-milestone:1000");
  const record=(await db.ref("creatorDNA/"+uid).get()).val();
  return {record,followerCount};
});
exports.creatorDnaUpdateSettings=functions.region(REGION).https.onCall(async(data,context)=>{
  const uid=requireUser(context);
  const body=data||{},privacy=body.privacy||{},signature=body.signature||{};
  const allowedPrivacy=["showDnaBadge","showEvolution"];
  const allowedSignature=["enabled"];
  for(const key of Object.keys(privacy))if(!allowedPrivacy.includes(key)||typeof privacy[key]!=="boolean")fail("invalid-argument","Invalid Creator DNA privacy setting.");
  for(const key of Object.keys(signature))if(!allowedSignature.includes(key)||typeof signature[key]!=="boolean")fail("invalid-argument","Invalid Creator DNA signature setting.");
  const ref=db.ref("creatorDNA/"+uid);
  const result=await ref.transaction(record=>{
    if(!record)return;
    record.privacy={showDnaBadge:true,showEvolution:true,...(record.privacy||{}),...privacy};
    record.signature={enabled:false,styleVersion:1,...(record.signature||{}),...signature};
    record.updatedAt=Date.now();
    return record;
  },undefined,false);
  if(!result.committed)fail("not-found","Creator DNA record not found.");
  return {record:result.snapshot.val()};
});
exports.creatorDnaRecordPublishedPost=functions.region(REGION).https.onCall(async(data,context)=>{
  const uid=requireUser(context);
  const postId=String(data&&data.postId||"");
  if(!/^[A-Za-z0-9_-]{1,160}$/.test(postId))fail("invalid-argument","Valid published post ID required.");
  const post=(await db.ref("posts/"+postId).get()).val();
  if(!post||String(post.ownerId||post.userId||"")!==uid)fail("permission-denied","Published post ownership could not be verified.");
  await ensureCreatorDna(uid);
  const eventRef=db.ref("creatorDnaPublishedPosts/"+uid+"/"+postId);
  const claim=await eventRef.transaction(current=>current||{postId,createdAt:Date.now()},undefined,false);
  if(!claim.committed){
    const saved=(await db.ref("creatorDNA/"+uid).get()).val()||{};
    return {ok:true,duplicate:true,totalPublishedVideos:Number(saved.evolution?.totalPublishedVideos)||0};
  }
  let count=0;
  const dnaRef=db.ref("creatorDNA/"+uid);
  const update=await dnaRef.transaction(record=>{
    if(!record)return;
    record.evolution=record.evolution||{};
    count=Math.max(0,Number(record.evolution.totalPublishedVideos)||0)+1;
    record.evolution.totalPublishedVideos=count;
    record.updatedAt=Date.now();
    return record;
  },undefined,false);
  if(!update.committed)fail("aborted","Creator DNA publish count could not be updated.");
  let achievement=null;
  if(count===1)achievement=await awardCreatorDnaAchievement(uid,"first_publish","publish:"+postId);
  else if(count>=5)achievement=await awardCreatorDnaAchievement(uid,"five_publishes","publish-milestone:5");
  return {ok:true,duplicate:false,totalPublishedVideos:count,achievementAwarded:!!achievement?.awarded};
});
exports.creatorDnaInviteCollaboration=functions.region(REGION).https.onCall(async(data,context)=>{
  const uid=requireUser(context),partnerUid=String(data&&data.partnerUid||"").trim();
  const postId=String(data&&data.postId||"").trim();
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(partnerUid)||partnerUid===uid)fail("invalid-argument","A different valid creator account is required.");
  const partner=await admin.auth().getUser(partnerUid).catch(()=>null);
  if(!partner)fail("not-found","Invited creator account was not found.");
  const ref=db.ref("creatorDnaCollaborations").push();
  const invite={id:ref.key,participants:{[uid]:true,[partnerUid]:true},inviterUid:uid,inviteeUid:partnerUid,postId,status:"pending",createdAt:Date.now(),updatedAt:Date.now()};
  await ref.set(invite);
  return {invite};
});
exports.creatorDnaRespondCollaboration=functions.region(REGION).https.onCall(async(data,context)=>{
  const uid=requireUser(context),collaborationId=String(data&&data.collaborationId||""),accept=data&&data.accept===true;
  if(!/^[A-Za-z0-9_-]{8,160}$/.test(collaborationId))fail("invalid-argument","Valid collaboration ID required.");
  const ref=db.ref("creatorDnaCollaborations/"+collaborationId);
  const result=await ref.transaction(item=>{
    if(!item||item.inviteeUid!==uid||item.status!=="pending")return;
    item.status=accept?"accepted":"declined";item.respondedAt=Date.now();item.updatedAt=Date.now();return item;
  },undefined,false);
  if(!result.committed)fail("permission-denied","This invitation is not available to your account.");
  if(accept){
    const inviter=result.snapshot.val().inviterUid;
    await Promise.all([ensureCreatorDna(uid),ensureCreatorDna(inviter)]);
    await Promise.all([
      db.ref("creatorDNA/"+uid+"/collaborations/"+collaborationId).set({partnerUid:inviter,status:"accepted",createdAt:Date.now()}),
      db.ref("creatorDNA/"+inviter+"/collaborations/"+collaborationId).set({partnerUid:uid,status:"accepted",createdAt:Date.now()})
    ]);
    await Promise.all([uid,inviter].map(async creatorUid=>{
      const ref=db.ref("creatorDNA/"+creatorUid);
      await ref.child("evolution/collaborations").transaction(value=>Math.max(0,Number(value)||0)+1,undefined,false);
    }));
    await Promise.all([uid,inviter].map(async creatorUid=>{
      const count=Number((await db.ref("creatorDNA/"+creatorUid+"/evolution/collaborations").get()).val()||0);
      if(count>=10)await awardCreatorDnaAchievement(creatorUid,"ten_collabs","collaboration-milestone:10");
    }));
    await Promise.all([
      awardCreatorDnaAchievement(uid,"first_collab","collab:"+collaborationId),
      awardCreatorDnaAchievement(inviter,"first_collab","collab:"+collaborationId)
    ]);
  }
  return {ok:true,status:result.snapshot.val().status};
});

exports.creatorDnaListCollaborations=functions.region(REGION).https.onCall(async(data,context)=>{
  const uid=requireUser(context);
  const rows=(await db.ref("creatorDnaCollaborations").get()).val()||{};
  const items=Object.entries(rows).filter(([,item])=>item&&item.participants&&item.participants[uid]===true)
    .map(([id,item])=>({id,...item})).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)).slice(0,100);
  return {items};
});
