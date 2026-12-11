const A = require("../app.js");
const item = { id: "123_1", text: "You're BROKE / you're poor", author: "MonricOW" };
class F { constructor(parts, name, opts) { this.name = name; this.type = opts.type; this.parts = parts; } }
const okFetch = async () => ({ ok: true, status: 200, blob: async () => "BLOB" });
const copied = []; const copy = async (s) => copied.push(s);
function nav(o) { return Object.assign({ calls: [] }, o); }
(async () => {
  const assert = require("assert");
  // 1. iOS-like: canShare files true, share resolves
  let n = nav({ canShare: (d) => !!d.files, share: async function (d) { n.calls.push(d); } });
  let cache = new Map();
  assert.equal(await A.shareClip(item, "https://x/v/123_1.mp4", { nav: n, fetchFn: okFetch, FileCtor: F, cache, copy }), "shared-file");
  assert.equal(n.calls[0].files[0].type, "video/mp4"); assert.ok(n.calls[0].files[0].name.endsWith("_123_1.mp4"));
  // 2. gesture expired -> NotAllowedError -> cached, second tap shares instantly without fetching
  let first = true; let fetches = 0;
  n = nav({ canShare: () => true, share: async (d) => { if (first) { first = false; const e = new Error("x"); e.name = "NotAllowedError"; throw e; } n.calls.push(d); } });
  cache = new Map();
  const cf = async () => { fetches++; return okFetch(); };
  assert.equal(await A.shareClip(item, "u", { nav: n, fetchFn: cf, FileCtor: F, cache, copy }), "ready-tap-again");
  assert.equal(await A.shareClip(item, "u", { nav: n, fetchFn: cf, FileCtor: F, cache, copy }), "shared-file");
  assert.equal(fetches, 1);
  // 3. canShare files false (desktop Firefox-like with share) -> URL share
  n = nav({ canShare: (d) => !d.files, share: async (d) => n.calls.push(d) });
  assert.equal(await A.shareClip(item, "u", { nav: n, fetchFn: okFetch, FileCtor: F, cache: new Map(), copy }), "shared-url");
  assert.equal(n.calls[0].url, "u");
  // 4. user cancels sheet
  n = nav({ canShare: () => true, share: async () => { const e = new Error(); e.name = "AbortError"; throw e; } });
  assert.equal(await A.shareClip(item, "u", { nav: n, fetchFn: okFetch, FileCtor: F, cache: new Map(), copy }), "cancelled");
  // 5. no Web Share at all -> copy
  assert.equal(await A.shareClip(item, "u", { nav: {}, fetchFn: okFetch, FileCtor: F, cache: new Map(), copy }), "copied");
  assert.equal(copied[0], "u");
  // 6. fetch fails -> URL share
  n = nav({ canShare: () => true, share: async (d) => n.calls.push(d) });
  assert.equal(await A.shareClip(item, "u", { nav: n, fetchFn: async () => ({ ok: false, status: 404 }), FileCtor: F, cache: new Map(), copy }), "shared-url");
  // helpers
  assert.equal(A.fmtDur(65.4), "1:05"); assert.equal(A.slug("You're BROKE!!"), "you-re-broke");
  assert.ok(A.matches("andrew tate christmas dancing", "Christmas  tate"));
  console.log("all share/helper tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
