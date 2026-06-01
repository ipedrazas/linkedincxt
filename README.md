# LinkedIn Action Blocker for AI Agents

A Chrome (Manifest V3) extension that disables **write** actions on LinkedIn so a
browser — whether driven by a human or by an AI agent — can safely read and
navigate without performing them:

- **Create post**
- **Connect / Invite**
- **Comment**
- **Like / React**
- **Repost**
- **Message**

Built for use with agent browser-automation such as
[chrome-devtools-mcp](https://github.com/chromeDevTools/chrome-devtools-mcp/):
the agent can browse LinkedIn freely while these mutating actions stay blocked.

Each action can be toggled independently from the toolbar popup, plus a master
on/off switch. Settings sync via `chrome.storage.sync` and apply to all three
layers at once.

## How it works

LinkedIn is a single-page app with obfuscated, frequently-changing class names,
so the extension defends in depth with **three independent layers**:

1. **UI hide layer** (`src/content.js`) — a `MutationObserver`-driven scanner
   identifies action controls by their SVG **icon id** (locale-independent,
   e.g. `thumbs-up-outline-small`) with a fallback to accessible name
   (`aria-label` / visible text), and hides them. Re-runs as the feed loads more
   content on scroll, and restores controls when a category is toggled off.
2. **Click guard** (`src/content.js`) — a capture-phase `click` listener cancels
   the action for any blocked category. Catches clicks in the brief window
   before the scanner hides a control, keyboard activation, and synthetic DOM
   clicks dispatched by automation. A small toast confirms the block.
3. **Network layer** (`src/background.js`) — `declarativeNetRequest` dynamic
   rules block the underlying LinkedIn **voyager API** write endpoints (POST
   only). This is what makes the extension agent-*proof* rather than merely
   UI-proof: an automated client calling the API directly — bypassing the page
   — is still stopped. GET traffic (reading the feed, messages, profiles) is
   untouched.

Why three layers: the UI layer keeps the agent from *seeing* an actionable
control, the click guard stops UI activation if a control slips through, and the
network layer stops the mutation even if the request originates outside the page.

## Install (developer / unpacked)

1. Open `chrome://extensions`.
2. Enable **Developer mode** (top-right).
3. Click **Load unpacked** and select this folder.
4. Open or reload `https://www.linkedin.com`. Click the extension icon to toggle
   which actions are blocked. (After editing files, hit the card's refresh icon
   and reload the LinkedIn tab.)

## Files

```
manifest.json            MV3 manifest (storage + declarativeNetRequest)
src/content.js           UI hide scanner + capture-phase click guard
src/background.js         network-layer voyager-API blocking (dynamic DNR rules)
src/popup.html/.css/.js   toolbar UI with per-action toggles
icons/                   extension icons
```

## Tuning

- **UI matching** lives in `src/content.js`: `ICON_MAP` (locale-independent icon
  ids, preferred) and `nameCategory()` (text/aria fallback). The icon ids are
  the most stable signal across LinkedIn redesigns and languages.
- **Network endpoints** live in `src/background.js` under `ENDPOINTS` — a map of
  category → URL path fragments. Add/adjust fragments if LinkedIn changes its
  API surface.

## Notes / limitations

- Selectors and endpoint patterns reflect LinkedIn's surface as of mid-2026 and
  may need updating after a redesign. The icon-id and network layers are the
  most resilient; the visible-text rules are locale-dependent.
- LinkedIn creates original posts and reposts through the same `normShares`
  endpoint, so at the network layer the **post** and **repost** blocks overlap
  (blocking one may block the other). Both are on by default, so this only
  matters if you intentionally disable just one.
- The network layer deliberately blocks **POST** mutations only; reading is never
  affected. It does not attempt to block LinkedIn's GraphQL endpoint wholesale,
  since that also serves reads.
- This affects the LinkedIn web surface in this browser only; it does not change
  your account settings or the mobile apps.
