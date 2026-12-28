# Offerpath mobile

Flutter app, Android id `app.offerpath.mobile`. Job Hunter's phone app (pairing, push, queue, approvals, updates) with ForgeRoutine's learning pages, talking to the Offerpath API (`apps/api`). No AI runs on the phone: tutor answers, interview questions and the job hunt run on the user's desktop.

## Build and test

```bash
flutter pub get
flutter analyze
flutter test
flutter build apk --release --dart-define=OFFERPATH_SERVER_URL=http://<server-ip>:50005
```

`OFFERPATH_SERVER_URL` is the server root; the app adds `/api/v1`. Without it (a local `flutter run`), the sign-in screen asks for a server address. Leave `pubspec.yaml`'s `version:` alone: `pnpm release` stamps it, and CI sets the build number. CI names the APK `offerpath-<version>-<build>.apk` and uploads it to the server's downloads folder, which is what the in-app update check (`GET /api/v1/downloads`) reads.

Release signing comes from `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`; without them the APK is signed with the debug key (fine for local testing only).

**Firebase is optional.** Put the Firebase console's `google-services.json` in `android/app/` (CI writes it from a secret; it is git-ignored) to get instant push notifications with the app closed. Without it the app builds the same, and alerts arrive over the hub WebSocket while it runs and from a background check about every 15 minutes (WorkManager) while it's closed.

## Signing in

- **Pair with code** (main way): the desktop shows a QR code / 6-character code under Settings > Devices. The phone redeems it with `POST /api/v1/pairing/redeem` and gets a device token.
- **Email + password**: `POST /api/v1/auth/login` (or `/auth/register` for a new account), then `POST /api/v1/devices/register` `{name, kind: "mobile", platform}` with that access token.

Either way the phone keeps only the device token (Android Keystore), which the API accepts everywhere a JWT works. Signing out clears the push token and signs the device out on the server. If the hub closes the socket with **4401** (the phone was signed out from the desktop or the web), the app forgets the token and returns to sign-in.

## How it talks to the server

| What | Where |
|---|---|
| REST | `<server>/api/v1/...` with `Authorization: Bearer <deviceToken>` (`lib/services/api_client.dart`) |
| Live link to the desktop | WebSocket `<server>/api/v1/hub?token=<deviceToken>`, frames `{v, id, type, payload}` (`lib/services/hub_client.dart`, `docs/hub-protocol.md`) |
| Hunt data while the desktop is offline | `/applications`, `/applications/:id`, `/data/:collection` |
| Learning | `/playgrounds/*`, `/review/queue`, `/review/cards/:id{,/grade}`, `/interviews/*`, `/concepts/:id{,/explainer,/chat}`, `/progress/overview` |
| Calendar and practice reviews | `/calendar/events`, `/practice-calls`, `/practice-rooms` (reviews only) |
| Assistant | `/assistant/messages` (with `confirm: true`), `/assistant/messages/:id/actions/:index` |
| Interview prep | `/interview-preps{,/:id,/:id/regenerate,/:id/questions/:questionId/answer}`, `/interview-preps/ai` (where AI would run: `desktop`, `openai` or `null`) |
| Push token | `PUT /devices/me/push-token` `{token}` (null on sign-out) |
| Updates | `GET /downloads` (no auth) |

Errors are RFC 9457 problem details (`{type, title, status, detail, errors?}`), read into `ApiException`. `POST /desktop/request` answers `{data}` or `{error: {code, message}}`. A **503** means the user's desktop (and so Claude) is offline; the learning pages show "Your desktop is offline: AI answers come back when it's on" instead of an error, and keep whatever the user typed. Interview prep is the exception: it falls back to the user's own OpenAI key, so its 503 `ai-unavailable` says "Your laptop is offline and no OpenAI key is saved: AI answers come back when it's on."

## Screens

Bottom tabs since the redesign (2026-12-28; the phone approves, studies and practises; `docs/surfaces.md` → "The phone after the redesign"):

- **Today**: "Your day · 10 min" and **Start my day** (Needs you, Review, one weak answer, a short lesson, played as a list), the next interview with its **Cheat sheet**, the streak, applied today, the desktop's agent in one line.
- **Study**: Review (every mistake in one queue: lessons, prep, mock, practice and explain-back answers, Recall), Explain it back, today's mission, Keep reading, the track for the next interview, plugin interview questions, plugins, progress.
- **Interviews**: the next interview, its prep and its **Cheat sheet** (what to read just before the call, also with no internet), the others coming up, live practice, mock interviews, practice by topic, and Past practice (with the reviews of ended practice calls and rooms).
- **Inbox**: approvals one at a time, form questions answered in place, manual steps, and updates (the desktop's and the server's notifications; "Interview prep is ready" opens that prep, also from a system or Firebase notification and on a cold start).
- **More**: Ask Offerpath, Calendar, Progress, Portfolio, Run on your desktop, Queue, Job sites, Saved answers, Settings (appearance, morning reminder), About.

Review and the cheat sheet work offline: the last copy is kept on the phone, and grades given offline wait there and are sent once when the connection is back. A lesson's code step is never passed on the phone (its checks can't run here): the card stays due for the desktop or the web.

The theme mirrors `docs/design-system.md` (dark first, bundled fonts in `assets/fonts`); see its Phone section.

Every password field has a show/hide eye button labelled "Show password" / "Hide password".

## Layout

- `lib/services`: API client, hub socket, notifications, Firebase push, updates, local store.
- `lib/state`: controllers (auth, appearance, connection, applications, queue, notifications, Learn, ...).
- `lib/screens`: Today, Inbox, More and Job Hunter's screens; `lib/learn`: Study, Interviews and the learning pages; `lib/logic`: pure, tested rules (the day plan, the Review queue, the cheat sheet, links, the morning window); `lib/widgets/op.dart`: the design system's parts; `lib/theme`: the tokens.
- `test/`: unit and widget tests; `test/support/fake_api.dart` runs the real `ApiClient` against canned replies.
