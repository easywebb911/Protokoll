// Service Worker, activate: räumt nur alte "protokoll-…"-Versionen und WebLLM-Caches ("webllm/…") auf.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

test("activate löscht protokoll-v4 und webllm/model, behält protokoll-v5, transformers-cache und fremde Caches", async () => {
  const code = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  const store = new Set(["protokoll-v4", "protokoll-v5", "webllm/model", "transformers-cache", "andere-seite-cache"]);
  const deleted = [];
  const handlers = {};
  let claimed = false;
  const ctx = {
    URL, Promise, Response: globalThis.Response,
    caches: {
      keys: async () => [...store],
      delete: async (k) => { deleted.push(k); return store.delete(k); },
      open: async () => ({ addAll: async () => {}, put: async () => {} }),
    },
    self: {
      location: { origin: "https://example.test" },
      addEventListener: (type, fn) => { handlers[type] = fn; },
      clients: { claim: async () => { claimed = true; } },
      skipWaiting: async () => {},
    },
  };
  vm.runInNewContext(code, ctx);
  assert.ok(handlers.activate, "activate-Handler registriert");
  let wait;
  handlers.activate({ waitUntil: (p) => { wait = p; } });
  await wait;
  assert.deepEqual(deleted.sort(), ["protokoll-v4", "webllm/model"]);
  assert.deepEqual([...store].sort(), ["andere-seite-cache", "protokoll-v5", "transformers-cache"]);
  assert.ok(claimed, "clients.claim nach dem Aufräumen");
});
