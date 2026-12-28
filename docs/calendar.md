# Calendar

One calendar in Offerpath (sidebar → **Calendar**, on the desktop and the web
app) shows four things together:

- **Interviews** recorded on applications (an application → record an
  interview). They come from the hunt data the desktop syncs.
- **Interview preps** (Grow → Interview prep; see `interview-prep.md`). A prep for an interview that is
  also recorded on an application appears once, with links to both.
- **Your own events**: anything added with **Add event**, such as a follow-up,
  a reminder or a call. Each has an optional reminder (at the start, 10 or 30
  minutes, an hour or a day before).
- **Your Google Calendar**, if it's linked (below). Offerpath only reads it.

It opens on the **week**: an hour grid across the full width (08:00 to 20:00,
stretched to hold the week's events), with month and agenda views too.
Interviews are gold, your own events blue, Google Calendar grey. Clicking an
item shows it in the side panel (with nothing picked, the panel shows the next
interview): its details, **Open the workspace** for an interview (or "Make a
workspace for it"), its application, and **Add to Google Calendar**, which
opens Google Calendar's "new event" page filled in with that interview or
event. Your own events are edited and deleted there too.

## Linking Google Calendar

Offerpath reads a Google Calendar through its **secret address in iCal
format**. No Google sign-in is needed, and Offerpath can't change anything in
the calendar.

1. Open [Google Calendar settings](https://calendar.google.com/calendar/r/settings) on a computer.
2. Under "Settings for my calendars", click the calendar.
3. Open "Integrate calendar".
4. Copy the **Secret address in iCal format**.
5. In Offerpath, paste it into **Calendar → Google Calendar** and click **Link Google Calendar**.

The address is a secret: anyone who has it can read the calendar. Offerpath:

- checks that it is a Google iCal address and reads it once before saving it;
- stores it encrypted (`ENCRYPTION_KEY`, the same as the OpenAI key);
- never shows it again, never sends it to the apps, and never logs it or the events.

To stop sharing the calendar, click **Unlink**. To cut off the old address
everywhere, reset it in Google Calendar ("Reset" under the secret address),
then link the new one.

Google's events are read again after about 10 minutes. A change made in
Google Calendar can take that long to show, plus Google's own delay in
updating the address, which can be several hours. If Google can't be read,
everything else still shows, with a note saying why.

## Reminders

When Offerpath opens, **Coming up** lists the interviews and preps in the next
three days first, then today's events, and your own events whose reminder
falls in the next day. What is over is never listed, whatever its source (an
interview is often only a Google event). Once dismissed, it shows again the next day, also if
Offerpath stays open.

On the desktop, a system notification also goes out when an interview is less
than a day away, and again about an hour before it while the app is running.
Each goes out once.

## For developers

- API: `apps/api/src/modules/calendar`.
  - `GET|PUT|DELETE /calendar/google`
  - `GET /calendar/events?from&to` (at most 120 days)
  - `GET /calendar/reminders?tzOffset`
  - `POST /calendar/events`, `PATCH|DELETE /calendar/events/:id`
- Tables: `calendar_links`, which holds the encrypted address, and `calendar_events`.
- Interviews are read from the synced applications, not copied.
- iCal parsing and repeating events: `ical.js`, in `domain/ics.ts`.
- Pages: `packages/learn/src/features/calendar`, shared by the desktop and the web app.
- The desktop's notifications go through the Tauri command `show_notification`.
- The mobile app (Flutter) doesn't have the calendar yet.
