# Offerpath's Chrome extension

Hunt runs (discovery, applying, email applications, the reply check, profile updates) work in the user's own Chrome. Until 2026-12-29 they did it through Claude's extension, which connects from whichever Chrome profile it likes: that day a work profile was the one connected, so job sites showed as signed out and three applications were emailed from a work account. Offerpath's own extension (user decision) is paired from exactly one profile.

## Install and pair (once)

1. In the Chrome profile used for applying, open `chrome://extensions`, turn on Developer mode, click **Load unpacked** and choose the folder that Settings → Claude and Chrome shows (`%APPDATA%\Offerpath\chrome-extension`; the app writes it at every start).
2. The app shows the profile's email and a six-digit code, the same one as in the extension's popup. **Use this profile** pairs it; **Refuse** makes that profile stay quiet until its Connect button is clicked. It warns when the email isn't the one in the candidate's profile.

A profile asks once: the extension makes one connection, even though Chrome starts it twice when it loads (before 0.13.2 the same profile showed as two requests, and refusing the spare one left the paired profile marked as refused, so it stopped connecting after the app restarted). A profile that holds a pairing token ignores an older "refused" mark. Pairing another profile replaces the first. Until a profile is paired, runs the user starts still use Claude in Chrome. **What Offerpath starts by itself waits** (user decision, 2026-12-30): the scheduled Gmail checks and the nightly or immediate profile updates run only with a paired profile whose Chrome is connected, so they can never open the wrong one (`browser_ready_for_automatic_work`). Once one is, they **never fall back** to it: with that Chrome closed, a run waits five minutes and then stops with "Chrome isn't connected".

Updates need nothing: the version in `manifest.json` is stamped with the app's (`scripts/sync-versions.mjs`), the app writes the new files, and the extension reloads itself when the versions differ.

## How it works

```
claude -p  --(MCP over HTTP, a token per run)-->  the app, 127.0.0.1:47651  <--(WebSocket)--  the extension
```

- `crates/offerpath-core/src/browser`: the server. `/extension` accepts only connections whose `Origin` is our extension's id (fixed by the `key` in the manifest; no web page can send it) and gives work only to the paired one, known by a secret in the system's credential store. `/mcp` is what a Claude run gets through `--mcp-config`; its token stops working when the run ends (`RunAccess`).
- `apps/chrome-extension`: plain JavaScript, no build step. `background.js` holds the connection, Offerpath's tabs, and mouse, keyboard and screenshots (Chrome's debugger, hence the "started debugging this browser" bar). `page.js` runs in the pages, isolated from them: it reads them, finds elements and fills in fields, in frames from other sites and in shadow roots too.
- The tools have the names and inputs of Claude in Chrome's, so the skills fit both. `find` matches words, not meaning. `file_upload` without a `ref` answers the file request of the last click, which covers pages that make their file input only when clicked (LinkedIn Easy Apply).

## Rules in code

A prompt can be misread, so these don't depend on one (`browser/rules.rs`, `mcp.rs`, `background.js`, `page.js`):

- **Gmail**: every action in a `mail.google.com` tab first checks the account in its title. Anything but the candidate's own address is refused, and so is a page that doesn't show an account yet.
- **Files**: uploads come only from the run's own folders (links and `..` resolved), at most 15 MB each.
- **Read-only runs** (discovery, the reply check) have no `form_input` and no `file_upload`.
- **Passwords** are never typed, filled in or read. **CAPTCHAs** are never clicked.
- **Tabs**: only tabs Offerpath opened, or that opened from them, in a window of their own. The user's tabs can't even be listed.
- Only `http` and `https` pages open. A page's own question (`confirm`) is answered Cancel, and the run is told.

## Tests

- `cargo test -p offerpath-core --test browser_extension`, plus the unit tests in `browser/rules.rs`: pairing, refused profiles, run tokens and the rules, with a pretend extension.
- `cargo build -p offerpath-core --example browser_bridge`, then `pnpm --filter @offerpath/chrome-extension test:e2e`: the real extension in Playwright's Chromium on a made-up application form. Close the Offerpath app first (it holds the port the extension tries first). It also checks that one profile asks to be paired once and connects again by itself after Chrome stops it. Add `-- --claude` to have the real Claude CLI use it. Run by hand; not in CI.
