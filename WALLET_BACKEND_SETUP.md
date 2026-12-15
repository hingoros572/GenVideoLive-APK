# Gen Video Live Wallet — Secure Backend Phase

This branch adds a server-side Firebase Realtime Database wallet foundation. It does not activate payments or withdrawals in the Android app.

## Included Cloud Functions

- `createWalletForNewUser`: creates a zero-balance wallet when a Firebase Authentication account is created.
- `recordVerifiedWalletCredit`: admin-claim-only ledger credit. A payment, gift, or other earning event must be independently verified before this function is called. Repeated idempotency keys do not credit twice.
- `requestWalletWithdrawal`: authenticated-user request; requires a server-stored, verified and enabled payout profile and reserves the requested amount inside a wallet transaction.
- `reviewWalletWithdrawal`: admin-claim-only review. Supports pending → approved/rejected and approved → paid. Rejected requests are refunded once.

All functions are deployed to `asia-southeast1`, matching the existing Realtime Database region.

## Deployment prerequisites

1. Confirm the exact Firebase project ID in Firebase Console (do not assume it from the display name).
2. Install Firebase CLI on a trusted computer/CI runner and select that project with `firebase use --add`.
3. Cloud Functions deployment generally requires the Firebase project to use the Blaze billing plan. Do not upgrade or enable billing until the owner explicitly approves the cost and billing account.
4. Set the deployment environment variable `MIN_WITHDRAWAL_USD` to the business-approved minimum before enabling withdrawal requests.
5. Assign the custom Auth claim `admin: true` only to trusted administrators using the Firebase Admin SDK from a secure environment. Never let the mobile app set its own claims.
6. Deploy with `firebase deploy --only functions` after reviewing the project and billing settings.

## Payout account prerequisite

Before withdrawal requests can pass, a trusted administrator/server must create:

`/walletPayoutAccounts/{uid}/{Payoneer|Bank}`

with at least `{ "verified": true, "enabled": true }`. Do not store full bank/card credentials in this record. Use a compliant payout provider's token/reference and protect any personal data. Client rules must deny reads and writes to this path.

## Required RTDB security rules

Keep the already-published per-user wallet read rule. Add this sibling rule so the app cannot read or write private payout references:

```json
"walletPayoutAccounts": {
  "$uid": {
    ".read": false,
    ".write": false
  }
}
```

Do not replace the full rules file with this fragment. Admin SDK Cloud Functions bypass client security rules.

## Important limitations

- This is backend groundwork only; no payment provider is connected.
- No Google Play purchase verification, Payoneer disbursement, bank transfer, gift settlement, tax/KYC workflow, or reconciliation is implemented.
- Do not credit a wallet based only on a client-provided amount or success screen.
- Do not expose admin functions to ordinary users. The admin custom claim is mandatory.
- The mobile Wallet screen remains read-only and its Withdraw button remains disabled until provider verification, deployment, rules review, and end-to-end tests are complete.
- Test duplicate event delivery, concurrent withdrawals, insufficient balance, rejected withdrawal refunds, and admin-only access in a Firebase staging project before production.
