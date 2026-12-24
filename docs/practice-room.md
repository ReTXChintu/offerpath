# Practice room

The user opens a practice room in Offerpath and sends a friend a link. The
friend joins from a browser, **without an Offerpath account**, and the two
talk by voice, with video optional, peer to peer over WebRTC. The friend
asks the interview questions; the user answers.

Because the room is Offerpath's own, it knows whose audio is whose: the
remote stream is the friend (the interviewer) and the local microphone is
the user. Each is transcribed on its own, so there is no diarization and no
voiceprint. Inside the room the user gets:

- **Live hints:** 3-5 short key points for the question, shown while they
  answer. Key points, never a script. The user can turn them off
  ("practise without hints").
- **Feedback after each answer:** their answer, a score, line-by-line
  corrections (`{ quote, problem, better }`) and a stronger answer, from the
  interview-prep grader.
- **An after-call review:** every question and answer with its score,
  corrections and stronger answer, the weakest topics, and "Add to prep
  questions" for a room linked to a prep. Plus a list of past rooms.

It is not "Practice call", which takes system audio from a WhatsApp or Teams
call and gives feedback only after the user answers. The two live in
separate folders (`practice-room` here).

## The rule: live help only inside a practice room (hard)

Live help (hints before or while the user answers) is allowed **only inside
an Offerpath practice room**, never on audio captured from other apps
(WhatsApp, Teams, Zoom, a phone call, system audio). The room must stay
something that can't be pointed at a real interview:

- The interviewer side must have joined through the Offerpath room link and
  seen the join screen saying, word for word: "This is an Offerpath practice
  room. Your voice is transcribed by AI to help your friend practise." Joining
  needs a name and "I understand" (`consent: true`; the API refuses a join
  without it).
- Live hints only appear while a guest is connected to the room. The API
  checks it on every hint (`POST /practice-rooms/:id/exchanges/:eid/hints`
  answers 409 without a connected guest, with hints off, or once the room
  has ended); the page asks only while the friend is in the call.
- The friend's page never shows hints or feedback.

Keep all three. Feedback after an answer (grading) is fine anywhere; it's
the live part that is limited to the room.

## How it works

```
 owner (desktop app / web app at HTTPS)          friend (browser, /room.html#<token>)
   │  REST: rooms, hints, grading                      │  POST /practice-room-guest/room, /join
   │  signalling: WebSocket (web) or long poll (desktop)│  signalling: WebSocket
   └──────────────► Offerpath API (relay) ◄────────────┘
   ◄═══════════ WebRTC audio (+ video), peer to peer, STUN / TURN ═══════════►
   │
   ├─ own mic   ──► OpenAI Realtime transcription session (side "owner")
   └─ friend's audio (from the call) ──► second transcription session (side "guest")
```

Everything AI runs on the owner's device and the API; the friend's browser
only takes part in the call.

### Rooms and links

- `POST /practice-rooms` makes a room, optionally for a prep (its CV, job
  description, role and technologies steer the hints and grading). It returns
  the room and the **join link**: `<PRACTICE_ROOM_PUBLIC_URL>/room.html#<token>`.
- The token is 32 random bytes (base64url, 43 characters). Only its sha256 is
  stored (`practice_rooms.tokenHash`), so the link is shown once; the owner's
  window keeps it in session storage, and **New link**
  (`POST /practice-rooms/:id/link`) makes another and stops the old one.
- A link works for **3 hours** after it's made, or until the room ends.
- The token sits in the URL's fragment, which browsers never send to a
  server or in a Referer; the page posts it in a JSON body, never a URL, so
  it stays out of access logs.
- **One guest at a time.** The same guest (an id their browser keeps) may
  reconnect; anyone else gets "Someone else is already in this room".
- The friend's endpoints are public, checked by the token and rate-limited
  (10 a minute per address per route).

### Signalling

A small WebSocket gateway next to the device hub
(`apps/api/src/modules/practice-room/application/room-signal.gateway.ts`),
on the same port:

```
ws(s)://<api>/api/v1/practice-room/signal?ticket=<one-time ticket>
```

The device hub authenticates devices by device token; a friend has no
account and the web app has no device token, so a room connection opens
with a **ticket**: one use, valid 60 s, from `POST /practice-rooms/:id/signal-ticket`
(the owner) or `POST /practice-room-guest/join` (the friend). The relay
(`room-relay.ts`) never looks inside a signal.

| Server → client | When |
| --- | --- |
| `welcome` `{ role, peer }` | on connecting; `peer` is the other side if it's there |
| `peer-joined` `{ peer: { role, name } }` | the other side came (or came back) |
| `peer-left` `{ role }` | the other side left or dropped |
| `signal` `{ from, data }` | an offer, answer or ICE candidate, as sent |
| `ended` | the room ended (then the socket closes with 4000) |
| `replaced` | this connection was replaced by a newer one of the same side (4409) |

Clients send `{ type: 'signal', data }` and `{ type: 'leave' }`. Close
codes: 4401 bad or used ticket, 4409 replaced, 4410 room full, 4000 ended.
`data` is `{ description }` or `{ candidate }`.

The **desktop app** can't open that socket: its webview reaches the API only
through its Rust side (the device token never reaches the webview, and its
CSP allows no socket to the server). So the owner on the desktop uses the
same relay over HTTP: `POST /practice-rooms/:id/signal/poll`
`{ connectionId, after, waitMs ≤ 20000 }` (a long poll that returns
`{ messages, cursor, closed }`) and `POST /practice-rooms/:id/signal/send`
`{ connectionId, message }`. A new `connectionId` replaces the older
connection; an owner who stops polling for 35 s has left. The web app uses
the socket and falls back to polling if a proxy won't pass WebSockets.

### The call

`packages/learn/src/lib/practice-room/call.ts`:

- The **owner offers** whenever the friend arrives or comes back; the friend
  answers. Both add an audio and a video transceiver up front, so the camera
  goes on and off with `replaceTrack`, never a new negotiation.
- ICE servers come from the API: STUN from `PRACTICE_ROOM_STUN_URLS`
  (default `stun:stun.l.google.com:19302`), TURN from
  `PRACTICE_ROOM_TURN_URL` / `_USERNAME` / `_CREDENTIAL` when set.
- If the connection fails, the owner restarts ICE once; if it fails again,
  or nothing connects within 25 s, both sides say plainly that some networks
  (offices, mobile data, strict routers) block direct calls, and, when the
  server has no TURN relay, that one is missing and to try another network
  such as a phone hotspot. The room page also says up front when no TURN is
  set up.
- The microphone has the browser's **echo cancellation on** (unlike live
  practice): the friend's voice plays from the speakers and must not leak
  into the user's own stream, which is transcribed as their answers. The page
  suggests headphones.

### Transcription and turns

- `POST /practice-rooms/:id/transcription` `{ side: 'guest' | 'owner' }`
  mints a short-lived client secret from the user's OpenAI key (as live
  practice does), for a **transcription-only** session, GA fields:

  ```json
  {
    "type": "transcription",
    "audio": {
      "input": {
        "format": { "type": "audio/pcm", "rate": 24000 },
        "transcription": { "model": "<OPENAI_TRANSCRIBE_MODEL>", "prompt": "<role and technologies>" },
        "noise_reduction": { "type": "near_field" },
        "turn_detection": { "type": "server_vad", "threshold": 0.5, "prefix_padding_ms": 300, "silence_duration_ms": 900 }
      }
    }
  }
  ```

  `silence_duration_ms` is 900 for the friend and 1,200 for the user (who
  pauses to think). The page connects to
  `wss://api.openai.com/v1/realtime?intent=transcription` (by intent, not
  model, for transcription sessions) with the secret as a WebSocket
  subprotocol, like live practice. The model stays `gpt-transcribe`
  (`OPENAI_TRANSCRIBE_MODEL`): OpenAI's `gpt-live-transcribe` takes no server
  voice detection (`turn_detection` must be null), and the room relies on it
  to cut turns.
- Audio: each side's stream goes through live practice's AudioWorklet (PCM16,
  24 kHz, ~100 ms chunks) as `input_audio_buffer.append`. The friend's stream
  is the one arriving over the call; Chromium only feeds a remote WebRTC
  stream into Web Audio while it also plays in a media element, which the
  call view does.
- Events used: `input_audio_buffer.speech_started`, `input_audio_buffer.committed`,
  `conversation.item.input_audio_transcription.delta` / `.completed` / `.failed`,
  `error`. Completions can arrive out of order, so segments are handed on in
  commit order.
- **Pairing** (`turns.ts`): the friend's segments make up a question until
  the user starts speaking or the friend has been quiet for 1.2 s; the
  user's segments after it are the answer, until the friend asks something
  else, **Done answering** is pressed, or the call ends. A short "okay" or
  "mm-hmm" from the friend (three words or fewer, no question mark) while the
  user answers is listening, not a new question. The user talking before any
  question is ignored.

### Hints, feedback and the review

- A finished question is saved (`POST /practice-rooms/:id/exchanges`); with
  hints on and the friend connected, the page asks for hints right away.
- **Hints** (`practice-room.agent.ts`, `roomHintsAgent`): 3-5 key points
  under 12 words each, from the CV where the question is about the user's
  experience, never invented experience, plus a topic, on the **fast** model
  of the user's **OpenAI key**, for speed (user decision, the same exception
  as live practice). It also says when what was said isn't an interview
  question ("can you hear me?"); then the question is removed and no card is
  shown.
- **Feedback**: `POST .../exchanges/:eid/answer` `{ answer }` sends the
  question, the key points and the answer to the interview-prep grader
  (`prepAnswerGraderAgent`: CV, honesty and line-by-line rules) through the
  **PrepAiRouter**: Claude on the desktop first, the OpenAI key as the
  fallback. With hints off, the key points are written at this point, for
  grading only (`hintShown` stays false).
- Grading may take a while on Claude; the card says "Grading your answer…".
  Answers given at the very end are graded after the room ends, and the
  review looks again until they are.
- **Review**: the room's exchanges with score, corrections, mistakes, missed
  points and the stronger answer; the **weakest topics** (topics averaging
  below 7, weakest first); and, for a room with a prep, **Add to prep
  questions** (`POST .../exchanges/:eid/add-to-prep`), which reuses the prep
  service's `addQuestion` (the same one the assistant uses) with the
  question's topic and key points.

## API

All under `/api/v1`, problem details on error. `/practice-rooms/*` need the
bearer token (a JWT or a device token); `/practice-room-guest/*` are public.

| Route | Body | Returns |
| --- | --- | --- |
| `GET /practice-rooms/ready` | | `{ ready, reasons[], openai, publicUrl, turn }` |
| `GET /practice-rooms` | | `{ rooms: RoomSummary[] }`, newest first |
| `POST /practice-rooms` | `{ prepId?, title?, technologies?, hintsEnabled? }` | `{ room: RoomView, link }`. 400 with the reasons when not ready |
| `GET /practice-rooms/:id` | | `RoomView` (with exchanges, `weakestTopics`, `guest.connected`, `link.state`, `iceServers`, `turn`) |
| `PATCH /practice-rooms/:id` | `{ hintsEnabled?, title? }` | `RoomView` |
| `POST /practice-rooms/:id/link` | | `{ link, expiresAt }` (the old link stops) |
| `POST /practice-rooms/:id/end` | | `RoomView`, status `ENDED`; both sides hear `ended` |
| `DELETE /practice-rooms/:id` | | 204 |
| `POST /practice-rooms/:id/signal-ticket` | | `{ ticket, path }` |
| `POST /practice-rooms/:id/signal/poll` | `{ connectionId, after, waitMs }` | `{ messages, cursor, closed }` |
| `POST /practice-rooms/:id/signal/send` | `{ connectionId, message }` | `{ delivered }` |
| `POST /practice-rooms/:id/transcription` | `{ side: 'guest' \| 'owner' }` | `{ clientSecret, expiresAt, model, url }`. 503 with OpenAI's message when it refuses |
| `POST /practice-rooms/:id/exchanges` | `{ question }` | `RoomExchange` (201). 409 once ended |
| `POST /practice-rooms/:id/exchanges/:eid/hints` | | `RoomExchange` with `keyPoints`, `topic`, `hintShown: true`; or `{ smallTalk: true, id }`. 409 without a connected guest or with hints off |
| `POST /practice-rooms/:id/exchanges/:eid/answer` | `{ answer }` | the graded `RoomExchange`, or `{ smallTalk: true, id }` |
| `POST /practice-rooms/:id/exchanges/:eid/add-to-prep` | | `{ prepQuestionId }` (once) |
| `POST /practice-room-guest/room` | `{ token }` | `{ title, hostName, state: 'open' \| 'expired' \| 'ended', occupied }` |
| `POST /practice-room-guest/join` | `{ token, name, guestId?, consent: true }` | `{ ticket, guestId, signalPath, iceServers, title, hostName }`. 409 expired, ended or occupied |

Tables: `practice_rooms` (user-scoped; `tokenHash`, `tokenExpiresAt`,
`hintsEnabled`, `guestName`, status) and `practice_room_exchanges`
(`question`, `answer`, `topic`, `keyPoints`, `hintShown`, `score`,
`corrections` JSONB, `mistakes`, `covered`, `missed`, `feedback`,
`improvedAnswer`, `prepQuestionId`, `order`, timestamps), migration
`20261224400000_practice_room`.

## Where each side runs, and HTTPS

Browsers give the microphone (and camera) only to a **secure context**:
HTTPS, or localhost. The web app is served as plain `http://<ip>:50004`, so
a friend's browser can't use the mic there, and neither can the owner's.

- **The owner** runs the room in the **desktop app** (WebView2's
  `http://tauri.localhost` is a secure context; the app already allows its
  own pages the microphone, and WebView2 asks once for the camera), or in the
  web app opened at the HTTPS address below. Over plain http the room page
  says so and offers the link and the review only.
- **The friend's page** is a separate, small page of the web app build,
  `apps/web/room.html` (`src/room/main.tsx`): it loads none of the app
  (no Monaco), only the join screen and the call. It calls the API on its
  own origin (`/api/v1`), or `VITE_PRACTICE_ROOM_API_URL` when that's set
  at build time.
- `PRACTICE_ROOM_PUBLIC_URL` is that HTTPS address; the API builds the links
  from it. Unset (or plain http outside localhost), `GET /practice-rooms/ready`
  says what's missing and the create screen shows it instead of giving a
  link that can't work.
- At an HTTPS address the web app itself also calls `/api/v1` on its own
  origin (`apps/web/src/config.ts`), so the owner can use the web app there
  too.

### The hosting change (not done; the server owner does it)

Traefik already owns 80/443 on the server. Add **one HTTPS hostname**, for
example `practice.<your-domain>`, with a DNS A record to the server and a
Let's Encrypt certificate from Traefik's existing resolver, and two routes
on it:

| Rule | Goes to | Why |
| --- | --- | --- |
| ``Host(`practice.<domain>`) && PathPrefix(`/api`)`` (priority higher) | the API, port **50005** | REST, and the signalling WebSocket (`/api/v1/practice-room/signal`); Traefik passes WebSocket upgrades by itself |
| ``Host(`practice.<domain>`)`` | the web app, port **50004** | `room.html` and its assets (and the whole web app over HTTPS) |

With the containers, as Docker labels on the Offerpath container (the
entrypoint and resolver names are whatever the server's Traefik already
uses, e.g. `websecure` and `letsencrypt`; the container must be on Traefik's
network, `traefik-public` on the main server):

```yaml
labels:
  - traefik.enable=true
  - traefik.http.routers.offerpath-room-api.rule=Host(`practice.example.com`) && PathPrefix(`/api`)
  - traefik.http.routers.offerpath-room-api.priority=100
  - traefik.http.routers.offerpath-room-api.entrypoints=websecure
  - traefik.http.routers.offerpath-room-api.tls.certresolver=letsencrypt
  - traefik.http.routers.offerpath-room-api.service=offerpath-api
  - traefik.http.services.offerpath-api.loadbalancer.server.port=50005
  - traefik.http.routers.offerpath-room-web.rule=Host(`practice.example.com`)
  - traefik.http.routers.offerpath-room-web.entrypoints=websecure
  - traefik.http.routers.offerpath-room-web.tls.certresolver=letsencrypt
  - traefik.http.routers.offerpath-room-web.service=offerpath-web
  - traefik.http.services.offerpath-web.loadbalancer.server.port=50004
```

With PM2 instead (no container), the same two routers in Traefik's file
provider, with `services` pointing at `http://<host>:50005` and
`http://<host>:50004`.

Then in the server's `.env`:

```
PRACTICE_ROOM_PUBLIC_URL=https://practice.example.com
OFFERPATH_CORS_ORIGINS=http://<ip>:50004,https://practice.example.com
```

(The join page calls the API on its own origin, so CORS isn't needed for it;
listing the origin does no harm and covers the web app there.) No new port
is opened: `http://<ip>:50004` and `:50005` keep working as before. The
rate limit reads the first `X-Forwarded-For` address, which Traefik sets.

Optional, for networks that block direct calls: a TURN server (for example
coturn on 3478/UDP+TCP, or a hosted one) in `PRACTICE_ROOM_TURN_URL`,
`_USERNAME` and `_CREDENTIAL`. These are static credentials that every guest
receives, so use a TURN account meant for this and nothing else.

In development, `PRACTICE_ROOM_PUBLIC_URL=http://localhost:50004` works on
the same computer (localhost is a secure context), and the Vite dev proxy
passes the signalling WebSocket to the API.

## What needs a real two-person test

The unit and page tests cover the tokens and expiry, the relay and the
signalling flow with fake peers, turn pairing, the session's hint and
feedback flow, and the pages. Not covered, and to be checked with two real
people:

- **WebRTC across real networks**: home Wi-Fi to mobile data, an office
  network, with and without a TURN server; ICE restart; the camera turned on
  and off mid-call; reconnecting after a drop.
- **The HTTPS join page** behind Traefik: the certificate, `/api` routing,
  the WebSocket upgrade through Traefik, the mic test and permissions in
  Chrome, Edge, Firefox and Safari (iOS too).
- **OpenAI transcription with real audio**: both sessions accepting the
  `?intent=transcription` connection with an `ek_` secret as a subprotocol;
  the remote stream reaching the AudioWorklet in Chromium and WebView2;
  echo cancellation keeping the friend's voice out of the user's captions on
  laptop speakers; how well the 900/1,200 ms pauses and the 1.2 s question
  pause cut real questions and answers.
- The desktop's long-poll signalling through the Rust side, and WebView2's
  camera prompt.
