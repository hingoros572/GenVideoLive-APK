# Gen Video Live secure wallet backend

Project: `gen-video-live`  
Realtime Database: `asia-southeast1`  
Functions region: `asia-southeast1`

## Included
- Creates a zero-balance wallet for newly registered Firebase users.
- Authenticated live gift endpoint verifies the Firebase ID token, the active LiveKit room, its owner UID, and that the sender is a viewer in that room.
- Gift prices are validated against the server-side allowlist. The sender coin debit and creator pending gift-coin credit happen in one Realtime Database transaction with an idempotency key.
- Admin-only verified USD credits and withdrawal review.
- Authenticated withdrawal requests reserve available USD only when an administrator has verified and enabled the payout account.

Creator gift value is stored as `pendingGiftCoins`. It is deliberately NOT converted to USD until the owner approves the coin-to-USD rate, creator share, platform share, refunds and settlement rules. Payoneer is not connected by this backend.

## Required deployment configuration
Before deployment, configure these Functions environment values/secrets:
- `FIREBASE_DATABASE_URL=https://gen-video-live-default-rtdb.asia-southeast1.firebasedatabase.app`
- `LIVEKIT_URL` (the same LiveKit host used by the existing API)
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`
- `MIN_WITHDRAWAL_USD` (set only after the owner approves a minimum)

Do not commit secrets. Use Firebase Functions secrets for LiveKit credentials and a secure environment for deployment.

## Important billing gate
Deploying Firebase Cloud Functions generally requires the Firebase project to be on the Blaze billing plan and may incur charges. **Do not upgrade billing or deploy until the owner explicitly approves the billing account and costs.**

## Deploy
1. Confirm the selected Firebase project is exactly `gen-video-live`.
2. Review Functions billing and enable Blaze only with explicit owner approval.
3. Configure the values/secrets above.
4. From a trusted CI runner/computer, run `firebase use gen-video-live`.
5. Run `npm --prefix functions install`.
6. Run `npm --prefix functions run lint`.
7. Deploy with `firebase deploy --only functions`.
8. Publish `firebase-rtdb-blocking-rules.json` from Firebase Console after reviewing the full rules. The mobile client can read only its own wallet; client writes and all payout-account reads/writes are denied.
9. Test duplicate gift requests, insufficient balance, non-live senders, inactive hosts, concurrent gifts, withdrawal reservation, admin-only operations and refunds in a staging project.

## Not yet enabled
- Google Play purchase verification and coin purchase.
- Payoneer/bank disbursement API.
- Currency conversion, taxes, refunds, chargebacks and creator USD settlement.
- Production deployment or end-to-end tests.
