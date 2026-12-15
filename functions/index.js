const functions = require("firebase-functions/v1");
const admin = require("firebase-admin");

admin.initializeApp();
const db = admin.database();
const REGION = "asia-southeast1";
const SERVER_TIME = admin.database.ServerValue.TIMESTAMP;

function fail(code, message) {
  throw new functions.https.HttpsError(code, message);
}
function requireUser(context) {
  if (!context.auth) fail("unauthenticated", "Login required.");
  return context.auth.uid;
}
function requireAdmin(context) {
  const uid = requireUser(context);
  if (context.auth.token.admin !== true) fail("permission-denied", "Admin permission required.");
  return uid;
}
function validKey(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{12,100}$/.test(value);
}
function validUsd(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 1000000;
}

exports.createWalletForNewUser = functions.region(REGION).auth.user().onCreate(async (user) => {
  const walletRef = db.ref("wallets/" + user.uid);
  await walletRef.transaction((current) => current || {
    coinsBalance: 0,
    creatorEarnings: { availableUsd: 0, lifetimeUsd: 0 },
    transactions: {},
    withdrawals: {},
    createdAt: SERVER_TIME,
    updatedAt: SERVER_TIME
  }, undefined, false);
});

// This endpoint is intentionally restricted to server administrators.
// Payment/gift integrations must verify their event before calling this ledger operation.
exports.recordVerifiedWalletCredit = functions.region(REGION).https.onCall(async (data, context) => {
  requireAdmin(context);
  const uid = String(data && data.uid || "");
  const amountUsd = Number(data && data.amountUsd);
  const idempotencyKey = data && data.idempotencyKey;
  const reason = String(data && data.reason || "Verified creator credit").slice(0, 120);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid) || !validUsd(amountUsd) || !validKey(idempotencyKey)) {
    fail("invalid-argument", "Valid uid, positive amountUsd and idempotencyKey are required.");
  }
  const walletRef = db.ref("wallets/" + uid);
  const ledgerRef = db.ref("walletLedger/" + uid + "/" + idempotencyKey);
  const existing = await ledgerRef.get();
  if (existing.exists()) return { success: true, duplicate: true };
  const transactionId = idempotencyKey;
  const result = await walletRef.transaction((wallet) => {
    wallet = wallet || { coinsBalance: 0, creatorEarnings: { availableUsd: 0, lifetimeUsd: 0 }, transactions: {}, withdrawals: {} };
    wallet.creatorEarnings = wallet.creatorEarnings || {};
    wallet.transactions = wallet.transactions || {};
    if (wallet.transactions[transactionId]) return;
    const available = Number(wallet.creatorEarnings.availableUsd || 0);
    const lifetime = Number(wallet.creatorEarnings.lifetimeUsd || 0);
    wallet.creatorEarnings.availableUsd = Number((available + amountUsd).toFixed(2));
    wallet.creatorEarnings.lifetimeUsd = Number((lifetime + amountUsd).toFixed(2));
    wallet.transactions[transactionId] = { type: "creator_credit", description: reason, amountUsd, status: "completed", idempotencyKey, createdAt: Date.now() };
    wallet.updatedAt = SERVER_TIME;
    return wallet;
  });
  if (!result.committed) {
    const alreadyApplied = await walletRef.child("transactions/" + transactionId).get();
    if (alreadyApplied.exists()) return { success: true, duplicate: true };
    fail("aborted", "Wallet credit could not be committed.");
  }
  await ledgerRef.set({ type: "creator_credit", uid, amountUsd, reason, createdAt: SERVER_TIME });
  return { success: true, duplicate: false };
});

exports.requestWalletWithdrawal = functions.region(REGION).https.onCall(async (data, context) => {
  const uid = requireUser(context);
  const amountUsd = Number(data && data.amountUsd);
  const method = String(data && data.method || "");
  const idempotencyKey = data && data.idempotencyKey;
  if (!validUsd(amountUsd) || !validKey(idempotencyKey) || !["Payoneer", "Bank"].includes(method)) {
    fail("invalid-argument", "Valid amount, payout method and idempotency key are required.");
  }
  const min = Number(process.env.MIN_WITHDRAWAL_USD);
  if (!Number.isFinite(min) || min <= 0) fail("failed-precondition", "Withdrawal minimum has not been configured by the administrator.");
  if (amountUsd < min) fail("failed-precondition", "Amount is below the configured minimum withdrawal.");
  const payoutSnap = await db.ref("walletPayoutAccounts/" + uid + "/" + method).get();
  const payout = payoutSnap.val();
  if (!payout || payout.verified !== true || payout.enabled !== true) {
    fail("failed-precondition", "A verified and enabled payout account is required before requesting withdrawal.");
  }
  const walletRef = db.ref("wallets/" + uid);
  const existing = await walletRef.child("withdrawals/" + idempotencyKey).get();
  if (existing.exists()) return { success: true, duplicate: true, withdrawalId: idempotencyKey };
  const now = Date.now();
  const result = await walletRef.transaction((wallet) => {
    if (!wallet || !wallet.creatorEarnings) return;
    wallet.creatorEarnings.availableUsd = Number(wallet.creatorEarnings.availableUsd || 0);
    if (wallet.creatorEarnings.availableUsd < amountUsd) return;
    wallet.withdrawals = wallet.withdrawals || {};
    wallet.transactions = wallet.transactions || {};
    if (wallet.withdrawals[idempotencyKey]) return;
    wallet.creatorEarnings.availableUsd = Number((wallet.creatorEarnings.availableUsd - amountUsd).toFixed(2));
    wallet.withdrawals[idempotencyKey] = { amountUsd, method, status: "pending_review", createdAt: now, payoutAccountRef: method };
    wallet.transactions[idempotencyKey] = { type: "withdrawal_request", description: "Withdrawal requested", amountUsd: -amountUsd, status: "pending_review", createdAt: now };
    wallet.updatedAt = SERVER_TIME;
    return wallet;
  });
  if (!result.committed) fail("failed-precondition", "Insufficient available balance or wallet record missing.");
  return { success: true, duplicate: false, withdrawalId: idempotencyKey };
});

// Admin-only status updates. Rejected requests are refunded exactly once.
exports.reviewWalletWithdrawal = functions.region(REGION).https.onCall(async (data, context) => {
  requireAdmin(context);
  const uid = String(data && data.uid || "");
  const withdrawalId = String(data && data.withdrawalId || "");
  const nextStatus = String(data && data.status || "");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid) || !validKey(withdrawalId) || !["approved", "rejected", "paid"].includes(nextStatus)) {
    fail("invalid-argument", "Valid uid, withdrawalId and status are required.");
  }
  const walletRef = db.ref("wallets/" + uid);
  const result = await walletRef.transaction((wallet) => {
    const item = wallet && wallet.withdrawals && wallet.withdrawals[withdrawalId];
    if (!item) return;
    const allowed = nextStatus === "paid" ? item.status === "approved" : item.status === "pending_review";
    if (!allowed) return;
    item.status = nextStatus;
    item.reviewedAt = Date.now();
    wallet.transactions = wallet.transactions || {};
    const tx = wallet.transactions[withdrawalId];
    if (tx) tx.status = nextStatus;
    if (nextStatus === "rejected") {
      wallet.creatorEarnings = wallet.creatorEarnings || {};
      wallet.creatorEarnings.availableUsd = Number((Number(wallet.creatorEarnings.availableUsd || 0) + Number(item.amountUsd || 0)).toFixed(2));
      wallet.transactions["refund_" + withdrawalId] = { type: "withdrawal_refund", description: "Withdrawal rejected and refunded", amountUsd: Number(item.amountUsd || 0), status: "completed", createdAt: Date.now() };
    }
    wallet.updatedAt = SERVER_TIME;
    return wallet;
  });
  if (!result.committed) fail("failed-precondition", "Withdrawal is missing or has already been reviewed.");
  return { success: true, status: nextStatus };
});
