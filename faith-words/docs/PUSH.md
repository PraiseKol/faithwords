# Push notifications

## Already working (no setup)
These are **local** notifications scheduled on the phone by the app itself (Settings → *Reminders*):
- Daily verse reminder (your chosen time).
- **Streak alert** at 7:30 pm if you have a streak of 2+ days and have not checked in yet.
- **Come-back nudge** 4 days after you last opened the app.
They are re-planned every time the app opens, so they only fire if the player really has not been back.
They need `@capacitor/local-notifications` (already in `npm run cap:init`) and work only in the Android/iOS app.

## "Your turn" alerts in online duels (needs Firebase)
A message that arrives while the app is closed must come from a server, through Google's Firebase Cloud Messaging (FCM).
The app side is ready: after sign-in it registers the phone's token in the `push_tokens` table (`registerPush` in `js/extras.js`).
What is left, once the app is in the Play Store:
1. Create a free project at https://console.firebase.google.com, add an Android app with id `site.faithwords.app`, download `google-services.json` into `android/app/`.
2. `npm i @capacitor/push-notifications && npx cap sync`.
3. In Firebase → Project settings → Service accounts, create a private key (JSON) and add it to Supabase as an Edge Function secret (`FCM_SERVICE_ACCOUNT`).
4. Ask Claude to add the `notify-turn` function: a database trigger on `matches` that sends *"Your turn in Faith Words"* to the opponent's token(s) from `push_tokens`.
iPhone also needs an Apple Developer account (APNs key uploaded to Firebase).
