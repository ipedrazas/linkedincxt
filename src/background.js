/*
 * LinkedIn Action Blocker — background service worker
 *
 * Network layer (defense-in-depth for the agent use case). The content script
 * blocks the UI; this blocks the underlying API. An automated client driving
 * the page (e.g. via chrome-devtools-mcp) could call LinkedIn's voyager
 * endpoints directly and bypass the page entirely — these rules stop the
 * write/mutation requests at the network level.
 *
 * Uses declarativeNetRequest *dynamic* rules so each category mirrors the same
 * popup toggle as the UI layer. Rules are rebuilt whenever settings change.
 *
 * IMPORTANT: only POST requests to known mutation paths are blocked, so reading
 * the feed / messages / profiles (GET) is unaffected. urlFilter matching is
 * case-insensitive. Tune ENDPOINTS below if LinkedIn changes its API surface.
 */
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

// URL path fragments identifying each action's write endpoints. Lowercase
// (matching is case-insensitive). A request is blocked if its URL contains any
// fragment for an enabled category AND it is a POST to *.linkedin.com.
//
// Note: LinkedIn creates both original posts and reposts via "normShares", so a
// repost may also be caught by the "post" rules and vice-versa — acceptable
// since both are write actions and on by default.
const ENDPOINTS = {
  like: [
    "voyagersocialdashreactions",
    "/feed/reactions",
    "/reactions",
  ],
  comment: [
    "voyagersocialdashcomments",
    "voyagersocialdashnormcomments",
    "/socialactions/",
    "/comments",
  ],
  repost: [
    "voyagerfeeddashshares",
    "normshares",
    "reshare",
  ],
  post: [
    "voyagercontentcreationdashshares",
    "contentcreation",
    "ugcposts",
    "normshares",
  ],
  message: [
    "voyagermessagingdash",
    "/messaging/",
    "messengermessages",
    "/conversations",
  ],
  connect: [
    "voyagerrelationshipsdash",
    "/relationships/invitations",
    "norminvitations",
    "memberrelationships",
    "/invitations",
  ],
};

function buildRules(settings) {
  const rules = [];
  if (!settings.enabled) return rules;
  let id = 1;
  for (const [category, fragments] of Object.entries(ENDPOINTS)) {
    if (!settings.blocks[category]) continue;
    for (const fragment of fragments) {
      rules.push({
        id: id++,
        priority: 1,
        action: { type: "block" },
        condition: {
          urlFilter: fragment,
          requestMethods: ["post"],
          resourceTypes: ["xmlhttprequest"],
          requestDomains: ["linkedin.com"],
        },
      });
    }
  }
  return rules;
}

async function syncRules() {
  const stored = await chrome.storage.sync.get(DEFAULTS);
  const settings = {
    enabled: stored.enabled,
    blocks: { ...DEFAULTS.blocks, ...(stored.blocks || {}) },
  };

  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing.map((r) => r.id);
  const addRules = buildRules(settings);

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds,
    addRules,
  });
}

chrome.runtime.onInstalled.addListener(syncRules);
chrome.runtime.onStartup.addListener(syncRules);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync") syncRules();
});

// Also run when the service worker first spins up.
syncRules();
