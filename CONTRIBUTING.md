# Contributing

Thanks for helping improve **LinkedIn Action Blocker for AI Agents**. This is a
zero-dependency, vanilla-JS Manifest V3 extension — there is no build step. You
edit files and reload the extension.

## Project layout

```
manifest.json            MV3 manifest (storage + declarativeNetRequest)
src/content.js           UI hide scanner + capture-phase click guard
src/background.js         network-layer voyager-API blocking (dynamic DNR rules)
src/popup.html/.css/.js   toolbar UI with per-action toggles
icons/                   extension icons
```

## The three blocking layers

A change usually touches one layer. Know which one you're in:

1. **UI hide** (`src/content.js`) — finds action controls and hides them. Match
   logic is `categoryOf()`, which prefers `ICON_MAP` (locale-independent SVG
   icon ids) and falls back to `nameCategory()` (`aria-label` / visible text).
2. **Click guard** (`src/content.js`) — capture-phase `click` listener using the
   same `categoryOf()`; cancels blocked actions even for synthetic/dispatched
   clicks.
3. **Network** (`src/background.js`) — `declarativeNetRequest` dynamic rules that
   block POST requests to LinkedIn's voyager write endpoints. Patterns live in
   the `ENDPOINTS` map.

All three are driven by the same settings in `chrome.storage.sync`
(`{ enabled, blocks: { post, connect, comment, like, repost, message } }`).

## Dev setup

1. Open `chrome://extensions`, enable **Developer mode**, click **Load
   unpacked**, and select this folder.
2. After editing:
   - **content/popup changes** → reload the LinkedIn tab.
   - **`background.js` / `manifest.json` changes** → click the card's **refresh**
     icon (re-registers the service worker), then reload the LinkedIn tab.
3. Inspect logs: the popup/page via normal DevTools; the service worker via the
   **"service worker"** link on the extension card.

## How to fix or add a blocker

### A control isn't being hidden (UI layer)
1. Right-click the control in LinkedIn → **Inspect**, and copy its `outerHTML`.
2. Find the most stable signal, in order of preference:
   - an inline `<svg id="...">` → add the id fragment to `ICON_MAP`
     (substring-matched, so `repost` covers `repost-small`).
   - else an `aria-label` or visible text → add a rule in `nameCategory()`.
3. Prefer icon ids — they survive redesigns and are language-independent. Text
   rules only fire in LinkedIn's English UI.

### An action still reaches the API (network layer)
1. Perform the action with DevTools → **Network** open.
2. Find the `POST` request that performs it; copy a stable fragment of its URL
   path (lowercase; matching is case-insensitive).
3. Add the fragment to the right category in `ENDPOINTS` (`src/background.js`).
4. Confirm it now shows as `(blocked:declarativeNetRequest)` in the Network tab.
   Keep rules **POST-only** so reads (GET) are never affected.

### Adding a new blockable action
1. Add the key to `DEFAULTS.blocks` in **both** `content.js` and `background.js`,
   and to `popup.js`.
2. Add a matcher in `categoryOf` / `ICON_MAP` and a label in `LABELS`.
3. Add endpoint fragments in `ENDPOINTS`.
4. Add a `<li>` toggle row in `popup.html`.

## Testing checklist (manual)

There is no automated suite. Before opening a PR, on a logged-in LinkedIn tab:

- [ ] Each blocked action's control is hidden in the feed, **including posts
      loaded by scrolling** (the MutationObserver case).
- [ ] Toggling a category off in the popup **restores** its control without a
      page reload.
- [ ] Attempting a blocked action shows the toast and is `(blocked:...)` in the
      Network tab.
- [ ] Reading the feed, opening profiles, and viewing messages still work (no
      GET requests blocked).
- [ ] No console errors from the content script or service worker.

Run a quick syntax check on changed JS:

```sh
node --check src/content.js
node --check src/background.js
node --check src/popup.js
```

## Style

- Vanilla ES2020, no dependencies, no transpiler. Match the surrounding style:
  2-space indent, double quotes, `"use strict"`.
- Keep the matchers readable and commented — selectors are the part most likely
  to need future maintenance.
- Favor the most resilient signal available (icon id > aria-label > text;
  POST-path fragment for the network layer).

## Pull requests

Keep PRs focused (one layer / one action where possible) and note in the
description which LinkedIn surface you tested against (e.g. feed, profile,
messaging) and the date, since LinkedIn's DOM and API drift over time.

By contributing you agree your contributions are licensed under the project's
[MIT License](LICENSE).
