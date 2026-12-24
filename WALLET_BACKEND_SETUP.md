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

Creator gift accounting uses the previously approved rate of 100 coins = USD 1.50 and 70% creator / 30% platform share. A gift credits `pendingGiftCoins` and `pendingUsd` to the creator and records the platform share separately. Pending USD is not withdrawable until payout-provider approval and admin settlement. Payoneer is not connected by this backend. The approved purchase ceiling is USD 1,000; current Google Play packages are fixed at USD 1.50, 7.50, 15, 75 and 150, so larger totals require multiple purchases.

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

## Google Play coin purchases
- Product IDs expected by app and backend: `coins_100`, `coins_500`, `coins_1000`, `coins_5000`, `coins_10000`.
- Create each as an **Active one-time consumable in-app product** in Google Play Console for package `com.genvideolive.app` and set prices/localized availability there.
- Link a Google Cloud service account to Play Console with Android Publisher API access, enable the Google Play Developer API, and store the JSON key as Firebase Functions secret `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`.
- Deploy `verifyGooglePlayPurchase` only after the above configuration and billing approval.
- App displays `displayPrice` from Google Play. Checkout currency/payment methods are controlled by the user's Play country/account, not by a forced PKR/USD toggle.

## Not yet enabled
- Payoneer/bank disbursement API.
- Currency conversion, taxes, refunds, chargebacks and creator USD settlement.
- Production deployment or end-to-end tests.
