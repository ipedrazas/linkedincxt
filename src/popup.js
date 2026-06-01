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

const masterEl = document.getElementById("master");
const statusEl = document.getElementById("status");
const blockEls = Array.from(document.querySelectorAll("input[data-block]"));

let saveTimer = null;
function flash(msg) {
  statusEl.textContent = msg;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => (statusEl.textContent = ""), 1200);
}

function render(settings) {
  masterEl.checked = settings.enabled;
  document.body.classList.toggle("disabled", !settings.enabled);
  for (const el of blockEls) {
    el.checked = !!settings.blocks[el.dataset.block];
  }
}

function collect() {
  const blocks = {};
  for (const el of blockEls) blocks[el.dataset.block] = el.checked;
  return { enabled: masterEl.checked, blocks };
}

function save() {
  const settings = collect();
  chrome.storage.sync.set(settings, () => flash("Saved"));
  document.body.classList.toggle("disabled", !settings.enabled);
}

chrome.storage.sync.get(DEFAULTS, (stored) => {
  render({
    enabled: stored.enabled,
    blocks: { ...DEFAULTS.blocks, ...(stored.blocks || {}) },
  });
});

masterEl.addEventListener("change", save);
for (const el of blockEls) el.addEventListener("change", save);
