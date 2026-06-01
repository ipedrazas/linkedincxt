/*
 * LinkedIn Action Blocker — content script
 *
 * LinkedIn is a dynamic SPA whose class names are obfuscated and change often,
 * so we do NOT rely on container classes. Instead we identify controls by their
 * accessible name (aria-label, falling back to visible button text) — the one
 * signal that stays stable across redesigns and locales-ish.
 *
 * Two layers:
 *   1. Scanner   — a MutationObserver-driven sweep that finds matching buttons
 *                  and hides them (display:none). Re-runs as the feed mutates.
 *   2. Click guard — a capture-phase click listener that cancels the action for
 *                  any blocked category, in case a button is clicked in the brief
 *                  window before the scanner hides it (or via keyboard).
 *
 * A little container-level CSS handles the post composer and messaging overlay,
 * which are easier to hide by their (fairly stable) ids/classes.
 *
 * Categories: post, connect, comment, like, repost, message.
 */
(() => {
  "use strict";

  const DEFAULTS = {
    enabled: true,
    blocks: {
      post: true,
      connect: true,
      comment: true,
      like: true,
      repost: true,
      message: true,
    },
  };

  const LABELS = {
    post: "Create post",
    connect: "Connect",
    comment: "Comment",
    like: "Like / React",
    repost: "Repost",
    message: "Message",
  };

  let settings = DEFAULTS;

  // ---------------------------------------------------------------------------
  // Classification by accessible name
  // ---------------------------------------------------------------------------

  // Gather both the aria-label and the visible text — LinkedIn uses one or the
  // other inconsistently (e.g. the Like button's aria-label is "Reaction button
  // state: no reaction" while its visible text is "Like").
  function signals(el) {
    const aria = (el.getAttribute("aria-label") || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
    const text = (el.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
    return { aria, text };
  }

  // Language-agnostic fallback: LinkedIn's inline SVG icons carry stable `id`s
  // that don't change across locales (e.g. "thumbs-up-outline-small"). Matched
  // by substring so icon variants ("...-filled-small") still resolve.
  const ICON_MAP = [
    ["thumbs-up", "like"],
    ["reactions", "like"],
    ["comment", "comment"],
    ["repost", "repost"],
    ["reshare", "repost"],
    ["send-privately", "message"],
    ["connect", "connect"],
    ["compose", "post"],
  ];

  function iconCategory(ctrl) {
    const svg = ctrl.querySelector("svg[id]");
    if (!svg) return null;
    const id = (svg.id || "").toLowerCase();
    for (const [frag, cat] of ICON_MAP) {
      if (id.indexOf(frag) !== -1) return cat;
    }
    return null;
  }

  // Match by accessible name (visible text + aria-label). Locale-dependent.
  function nameCategory(ctrl) {
    const { aria, text } = signals(ctrl);
    if (!aria && !text) return null;
    const has = (re) => re.test(aria) || re.test(text);

    // Like + reaction trigger/flyout ("Like", "Reaction button state: ...",
    // "Open reactions menu", "React Celebrate", ...)
    if (/reaction/.test(aria) || has(/^react\b/) || aria === "like" || text === "like")
      return "like";
    // Comment (button is "Comment" / "Comment on ..."; ignores "8 comments")
    if (has(/^comment\b/)) return "comment";
    // Repost
    if (has(/^repost\b/)) return "repost";
    // Send-in-a-private-message (feed action bar) + messaging send/compose
    if (aria === "send" || text === "send" || has(/^send (in a private|this)/))
      return "message";
    if (has(/^message\b/)) return "message"; // not "messaging" (nav tab)
    // Connect / invite
    if (has(/\bconnect\b/) || has(/^invite\b/)) return "connect";
    // Create post
    if (has(/start a post|create a post/) || aria === "post" || text === "post")
      return "post";

    return null;
  }

  // Returns a category string or null. Container-independent. Prefers the
  // locale-independent icon id, falls back to the accessible name.
  function categoryOf(el) {
    const ctrl =
      el.closest && el.closest("button, [role='button'], a[href]");
    if (!ctrl) return null;
    return iconCategory(ctrl) || nameCategory(ctrl);
  }

  // ---------------------------------------------------------------------------
  // Container-level CSS (composer + messaging overlay)
  // ---------------------------------------------------------------------------

  const CSS_RULES = {
    post: [
      ".share-box-feed-entry__trigger",
      ".share-box-feed-entry",
      ".share-creation-state",
    ],
    message: ["#msg-overlay", ".msg-overlay-list-bubble"],
  };

  const STYLE_ID = "lab-blocker-style";

  function applyCss() {
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement("style");
      style.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(style);
    }
    if (!settings.enabled) {
      style.textContent = "";
      return;
    }
    const selectors = [];
    for (const [key, list] of Object.entries(CSS_RULES)) {
      if (settings.blocks[key]) selectors.push(...list);
    }
    style.textContent = selectors.length
      ? `${selectors.join(",\n")} {\n  display: none !important;\n}\n`
      : "";
  }

  // ---------------------------------------------------------------------------
  // Scanner — hide matching buttons; restore those no longer blocked
  // ---------------------------------------------------------------------------

  const HIDDEN_ATTR = "data-lab-hidden";

  function hide(el, cat) {
    el.style.setProperty("display", "none", "important");
    el.setAttribute(HIDDEN_ATTR, cat);
  }

  function restore(el) {
    el.style.removeProperty("display");
    el.removeAttribute(HIDDEN_ATTR);
  }

  function scan() {
    if (!settings.enabled) {
      document
        .querySelectorAll(`[${HIDDEN_ATTR}]`)
        .forEach(restore);
      return;
    }
    const candidates = document.querySelectorAll(
      "button, [role='button'], a[href]"
    );
    for (const el of candidates) {
      const cat = categoryOf(el);
      const blocked = cat && settings.blocks[cat];
      if (blocked) {
        if (el.getAttribute(HIDDEN_ATTR) !== cat) hide(el, cat);
      } else if (el.hasAttribute(HIDDEN_ATTR)) {
        restore(el);
      }
    }
  }

  let scanTimer = null;
  function queueScan() {
    if (scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      scan();
    }, 200);
  }

  const observer = new MutationObserver(queueScan);
  function startObserver() {
    if (!document.body) return;
    observer.observe(document.body, { childList: true, subtree: true });
    scan();
  }

  // ---------------------------------------------------------------------------
  // Click guard
  // ---------------------------------------------------------------------------

  function onClickCapture(event) {
    if (!settings.enabled) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const category = categoryOf(target);
    if (!category || !settings.blocks[category]) return;

    event.preventDefault();
    event.stopPropagation();
    if (typeof event.stopImmediatePropagation === "function") {
      event.stopImmediatePropagation();
    }
    toast(`"${LABELS[category]}" is disabled by LinkedIn Action Blocker`);
  }

  // ---------------------------------------------------------------------------
  // Toast
  // ---------------------------------------------------------------------------

  let toastEl = null;
  let toastTimer = null;
  function toast(message) {
    if (!document.body) return;
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.id = "lab-toast";
      toastEl.setAttribute("role", "status");
      Object.assign(toastEl.style, {
        position: "fixed",
        zIndex: "2147483647",
        bottom: "24px",
        left: "50%",
        transform: "translateX(-50%)",
        background: "#1d2226",
        color: "#fff",
        padding: "10px 16px",
        borderRadius: "8px",
        font: "14px/1.4 -apple-system, system-ui, sans-serif",
        boxShadow: "0 4px 16px rgba(0,0,0,.35)",
        pointerEvents: "none",
        opacity: "0",
        transition: "opacity .15s ease",
        maxWidth: "80vw",
      });
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = message;
    toastEl.style.opacity = "1";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (toastEl) toastEl.style.opacity = "0";
    }, 1800);
  }

  // ---------------------------------------------------------------------------
  // Wiring
  // ---------------------------------------------------------------------------

  document.addEventListener("click", onClickCapture, true);

  function loadAndApply() {
    chrome.storage.sync.get(DEFAULTS, (stored) => {
      settings = {
        enabled: stored.enabled,
        blocks: { ...DEFAULTS.blocks, ...(stored.blocks || {}) },
      };
      applyCss();
      scan();
    });
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync") loadAndApply();
  });

  applyCss();
  loadAndApply();

  if (document.body) {
    startObserver();
  } else {
    document.addEventListener("DOMContentLoaded", () => {
      applyCss();
      startObserver();
    });
  }
})();
