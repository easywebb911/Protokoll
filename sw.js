// Offline-Speicher für den Programmcode. Aufnahmen und Texte werden hier nie gespeichert oder gesendet.
const VERSION = "protokoll-v5";
// Kleine Dateien gleich beim Installieren; die großen onnxruntime-Dateien (vendor/…/*.wasm, ca. 27 MB)
// erst beim ersten Gebrauch (siehe fetch: vendor/ wird wie eine eigene Datei behandelt).
const SHELL = ["./", "./index.html", "./helpers.js", "./pcm-worklet.js",
  "./vendor/docx-9.11.0/index.iife.js", "./vendor/transformers-4.3.1/transformers.min.js"];

// Beim Aufräumen nur anfassen: ältere eigene Versionen ("protokoll-…") und die Sprachmodelle der
// früheren Probeseite. WebLLM 0.2.85 legt sie (Standard cacheBackend "cache") in Cache Storage unter
// "webllm/model", "webllm/config" und "webllm/wasm" ab. Andere Caches (z. B. "transformers-cache" mit
// dem Whisper-Modell) und localStorage bleiben unberührt; die Adresse teilen sich mehrere Seiten.
function isObsoleteCache(k) {
  return (k.startsWith("protokoll-") && k !== VERSION) || k.startsWith("webllm/");
}

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter(isObsoleteCache).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Modelldateien verwaltet die Bibliothek selbst

  // eigene Dateien (auch vendor/): erst Netz (neueste Version), ohne Netz aus dem Speicher
  const isVendor = url.pathname.includes("/vendor/");
  e.respondWith(
    fetch(req).then((res) => {
      if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || (isVendor ? Response.error() : caches.match("./index.html"))))
  );
});
