# Gen Video Live Wallet — Firebase Read-Only Phase

This phase connects the Wallet screen to the existing Firebase Realtime Database and the signed-in user's Firebase ID token.

## Database path

Each account reads only:

`/wallets/{firebaseAuthUid}`

Suggested server-owned record shape:

```json
{
  "coinsBalance": 0,
  "creatorEarnings": {
    "availableUsd": 0,
    "lifetimeUsd": 0
  },
  "transactions": {},
  "withdrawals": {},
  "updatedAt": 0
}
```

The app accepts these balance fields:
- `coinsBalance` (or legacy `coins`)
- `creatorEarnings.availableUsd` (or `availableEarnings` / `available`)
- `creatorEarnings.lifetimeUsd` (or `lifetimeEarnings` / `lifetime`)

Transactions and withdrawals can be Firebase objects keyed by record ID or arrays. Each record should include a timestamp in milliseconds, status, type/description, and amount/amountUsd as appropriate.

## Required security model

The mobile app is read-only for wallet balances, transactions, and withdrawal records. Do not allow a client app to write or edit balances, earnings, Coins, transactions, or payout status.

The following is a **rules fragment only**, not a complete replacement for the project's existing Realtime Database rules. Merge it into the existing rules without deleting or weakening rules for posts, users, followers, messages, or other app features:

```json
{
  "rules": {
    "wallets": {
      "$uid": {
        ".read": "auth != null && auth.uid === $uid",
        ".write": false
      }
    }
  }
}
```

If the existing rules already define a `wallets` path, review and merge carefully rather than adding a duplicate key.

## What is intentionally disabled

- Client-side balance creation or modification
- Coins purchases and payment gateway calls
- Gift-to-earnings crediting
- Withdrawal submission and payout account detail storage
- Admin approval/status changes

A trusted server/Cloud Function must create the initial zero-balance record and perform every balance-changing operation. It must validate gift/purchase events, prevent duplicate processing with idempotency keys, and maintain an append-only transaction ledger. Withdrawal reservation and approval must also happen server-side.

## Current behavior

- Wallet screen fetches `/wallets/{uid}.json` using the signed-in Firebase ID token.
- If no record exists, the screen displays zero balances and explains that the wallet record has not yet been created.
- If Firebase rules deny the read, the screen displays the returned setup/error message.
- The refresh icon reloads the current user's wallet.
- No payment is sent and no client-side balance is changed.
