// Volltranskript als Word-Datei: echte docx-Bibliothek aus vendor/, erzeugte Datei entpacken und prüfen.
// Alle Beispielsätze sind erfunden.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import zlib from "node:zlib";
import { buildTranscriptDoc, pauseText } from "../helpers.js";

// ---- docx aus vendor/ in Node laden und erzeugte Datei entpacken (übernommen aus niederschrift.test.mjs) ----
function loadDocx() {
  const code = fs.readFileSync(new URL("../vendor/docx-9.11.0/index.iife.js", import.meta.url), "utf8");
  const ctx = { console, setTimeout, clearTimeout, TextEncoder, TextDecoder, Blob, Uint8Array, ArrayBuffer, Promise, Buffer };
  ctx.globalThis = ctx; ctx.window = ctx; ctx.self = ctx;
  vm.runInNewContext(code + "\n;globalThis.docx = docx;", ctx);
  return ctx.docx;
}
function unzip(buf) {
  const files = {};
  let eocd = buf.length - 22;
  while (buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = buf.readUInt16LE(eocd + 10); n--;) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nl);
    const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const raw = buf.subarray(start, start + csize);
    files[name] = (method === 8 ? zlib.inflateRawSync(raw) : raw).toString("utf8");
    p += 46 + nl + el + cl;
  }
  return files;
}
const textOf = (xml) => [...xml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]).join(" ");

test("Word: gültige Volltranskript-Datei mit Titel, Zeitmarke, Text und Pausen-Zeile", async () => {
  const docx = loadDocx();
  const meta = { title: "Sitzung der Fachschaft", date: "2026-10-18", participants: "Lisa Meier, Tom Maier", duration: "01:05:00", model: "whisper-test" };
  const pause = pauseText({ from: 125, to: 190 });
  const segs = [
    { start: 0, text: "Guten Abend, wir beginnen." },
    { start: 125, text: pause, kind: "pause" },
    { start: 3725, text: "  Der Haushalt wird vorgestellt.  " },
    { start: 3800, text: "   " }, // leere Stücke fallen weg
  ];
  const blob = await docx.Packer.toBlob(buildTranscriptDoc(docx, meta, segs));
  const buf = Buffer.from(await blob.arrayBuffer());
  assert.equal(buf.readUInt32LE(0), 0x04034b50, "Zip-Kopf");
  const files = unzip(buf);
  for (const f of ["[Content_Types].xml", "word/document.xml"]) assert.ok(files[f], f);
  for (const [name, xml] of Object.entries(files)) if (name.endsWith(".xml")) {
    assert.ok(xml.startsWith("<?xml"), name);
    assert.ok(!/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(xml), `${name}: keine ungültigen Zeichen`);
  }
  const body = textOf(files["word/document.xml"]);
  for (const t of [
    "Volltranskript", "Nur zur internen Verwendung. Nicht Bestandteil der Niederschrift.",
    "Titel:", "Sitzung der Fachschaft", "Transkript",
    "[00:00:00]", "Guten Abend, wir beginnen.",
    "[01:02:05]", "Der Haushalt wird vorgestellt.",
    pause,
  ]) assert.ok(body.includes(t), t);
  assert.equal(pause, "[Pause 00:02:05–00:03:10]");
  assert.ok(!body.includes("[00:02:05] [Pause"), "Pausen-Zeile ohne eigene Zeitmarke");
  assert.ok(!body.includes("(kein Text erkannt)"));
});

test("Word: ohne Text erscheint „(kein Text erkannt)“", async () => {
  const docx = loadDocx();
  const files = unzip(Buffer.from(await (await docx.Packer.toBlob(buildTranscriptDoc(docx, {}, []))).arrayBuffer()));
  assert.ok(textOf(files["word/document.xml"]).includes("(kein Text erkannt)"));
});
