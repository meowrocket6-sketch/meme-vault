/* Meme Vault — static, no build step. */
(function (root) {
  "use strict";

  // ---------- pure helpers (also unit-tested in node) ----------
  function slug(s) {
    var t = (s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48).replace(/-+$/, "");
    return t || "clip";
  }
  function fileName(item) { return slug(item.text || ("clip by " + item.author)) + "_" + item.id + ".mp4"; }
  function fmtDur(s) { s = Math.round(s); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
  function haystack(item, cats) {
    return (item.text + " " + item.author + " " + cats[item.cat] + " " + item.tags.join(" ")).toLowerCase();
  }
  function matches(hay, q) {
    var terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    for (var i = 0; i < terms.length; i++) if (hay.indexOf(terms[i]) < 0) return false;
    return true;
  }

  /**
   * Share a clip. Tries (1) native file share of the same-origin mp4,
   * (2) native URL share, (3) clipboard copy. Returns a string describing the outcome.
   * deps: {nav, fetchFn, FileCtor, cache, copy}
   * cache: Map id -> File (lets a second tap share instantly when iOS
   * rejects the first share because the user gesture expired during download).
   */
  async function shareClip(item, videoUrl, deps) {
    var nav = deps.nav, cache = deps.cache;
    var file = cache.get(item.id);
    var canFiles = !!(nav && nav.canShare && nav.share);
    if (canFiles) {
      try {
        if (!file) {
          var r = await deps.fetchFn(videoUrl);
          if (!r.ok) throw new Error("HTTP " + r.status);
          var blob = await r.blob();
          file = new deps.FileCtor([blob], fileName(item), { type: "video/mp4" });
          cache.set(item.id, file);
        }
        if (nav.canShare({ files: [file] })) {
          await nav.share({ files: [file] });
          return "shared-file";
        }
      } catch (e) {
        if (e && e.name === "AbortError") return "cancelled";
        if (e && e.name === "NotAllowedError" && file) return "ready-tap-again";
        // otherwise fall through to URL share
      }
    }
    if (nav && nav.share) {
      try {
        await nav.share({ title: "Meme Vault clip", url: videoUrl });
        return "shared-url";
      } catch (e2) {
        if (e2 && e2.name === "AbortError") return "cancelled";
      }
    }
    await deps.copy(videoUrl);
    return "copied";
  }

  var api = { slug: slug, fileName: fileName, fmtDur: fmtDur, haystack: haystack, matches: matches, shareClip: shareClip };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  // ---------- browser app ----------
  var BATCH = 24;
  var state = { q: "", cat: -1, sort: "new", order: null, list: [], shown: 0 };
  var DATA, CATS, ITEMS, HAY, POSTCOUNT = {};
  var fileCache = new Map();
  var $ = function (s) { return document.querySelector(s); };
  var grid = $("#grid"), chipsEl = $("#chips"), countEl = $("#count");

  function absUrl(p) { return new URL(p, location.href).href; }
  function videoPath(it) { return "v/" + it.id + ".mp4"; }
  function anchor(it) { return POSTCOUNT[it.post] > 1 ? it.id : it.post; }
  function deepLink(it) { return location.origin + location.pathname + "#" + anchor(it); }

  function toast(msg) {
    var t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("show"); }, 2200);
  }
  async function copyText(s) {
    try { await navigator.clipboard.writeText(s); return true; } catch (e) {
      var ta = document.createElement("textarea"); ta.value = s; ta.setAttribute("readonly", "");
      ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); } catch (e2) {} document.body.removeChild(ta); return true;
    }
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e;
  }

  function card(it) {
    var c = el("article", "card"); c.id = "c-" + it.id;
    var v = el("div", "vid");
    var video = document.createElement("video");
    video.setAttribute("playsinline", ""); video.setAttribute("webkit-playsinline", "");
    video.controls = true; video.preload = "none"; video.poster = "p/" + it.id + ".jpg";
    video.setAttribute("src", videoPath(it));
    video.addEventListener("play", function () {
      document.querySelectorAll("video").forEach(function (o) { if (o !== video && !o.paused) o.pause(); });
    });
    v.appendChild(video); c.appendChild(v);

    var b = el("div", "body");
    b.appendChild(el("p", "cap" + (it.text ? "" : " none"), it.text || ("No caption — posted by @" + it.author)));
    b.appendChild(el("div", "cat", CATS[it.cat]));
    var tg = it.tags.filter(function (t) { return t !== "Andrew Tate"; });
    if (tg.length) b.appendChild(el("div", "tags", tg.join(" · ")));
    var m = el("div", "meta");
    var d = new Date(it.date);
    m.appendChild(el("span", "", d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })));
    m.appendChild(el("span", "", "♥ " + it.likes));
    m.appendChild(el("span", "", "⏱ " + fmtDur(it.dur)));
    m.appendChild(el("span", "", "@" + it.author));
    b.appendChild(m);

    var a = el("div", "actions");
    var sh = el("button", "share", "Share");
    sh.addEventListener("click", async function () {
      var hadFile = fileCache.has(it.id);
      if (!hadFile && navigator.canShare) { sh.disabled = true; sh.textContent = "Preparing…"; }
      var res = await shareClip(it, absUrl(videoPath(it)), {
        nav: navigator, fetchFn: fetch.bind(window), FileCtor: File, cache: fileCache, copy: copyText
      });
      sh.disabled = false; sh.textContent = "Share";
      if (res === "ready-tap-again") { sh.textContent = "Tap to share"; toast("Video ready — tap Share again"); }
      else if (res === "copied") toast("Link copied");
    });
    a.appendChild(sh);
    var dl = el("a", "", "Download"); dl.href = videoPath(it); dl.setAttribute("download", fileName(it)); a.appendChild(dl);
    var cp = el("button", "", "Copy link");
    cp.addEventListener("click", function () { copyText(deepLink(it)).then(function () { toast("Link copied"); }); });
    a.appendChild(cp);
    var op = el("a", "", "Post ↗"); op.href = it.url; op.target = "_blank"; op.rel = "noopener"; a.appendChild(op);
    b.appendChild(a);
    c.appendChild(b);
    return c;
  }

  function compute() {
    var base = [];
    for (var i = 0; i < ITEMS.length; i++) if (matches(HAY[i], state.q)) base.push(i);
    var counts = CATS.map(function () { return 0; });
    base.forEach(function (i) { counts[ITEMS[i].cat]++; });
    renderChips(base.length, counts);
    var list = state.cat < 0 ? base : base.filter(function (i) { return ITEMS[i].cat === state.cat; });
    if (state.sort === "likes") list.sort(function (a, b) { return ITEMS[b].likes - ITEMS[a].likes || a - b; });
    else if (state.sort === "long") list.sort(function (a, b) { return ITEMS[b].dur - ITEMS[a].dur || a - b; });
    else if (state.sort === "random") list.sort(function (a, b) { return state.order[a] - state.order[b]; });
    state.list = list; state.shown = 0;
    grid.textContent = "";
    $("#empty").hidden = list.length > 0;
    countEl.textContent = list.length + " of " + ITEMS.length + " clips";
    more();
  }
  function more() {
    var end = Math.min(state.shown + BATCH, state.list.length), frag = document.createDocumentFragment();
    for (var k = state.shown; k < end; k++) frag.appendChild(card(ITEMS[state.list[k]]));
    grid.appendChild(frag); state.shown = end;
  }
  function renderChips(total, counts) {
    chipsEl.textContent = "";
    function chip(label, n, idx) {
      var b = el("button", "chip" + (state.cat === idx ? " on" : "") + (n === 0 ? " zero" : ""));
      b.appendChild(document.createTextNode(label)); var s = el("b", "", String(n)); b.appendChild(s);
      b.addEventListener("click", function () { state.cat = idx; compute(); window.scrollTo(0, 0); });
      chipsEl.appendChild(b);
    }
    chip("All", total, -1);
    CATS.forEach(function (c, i) { chip(c, counts[i], i); });
    var on = chipsEl.querySelector(".on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function showPinned() {
    var h = decodeURIComponent(location.hash.slice(1));
    var pin = $("#pinned"); pin.textContent = ""; pin.hidden = true;
    if (!h) return;
    var it = ITEMS.find(function (x) { return x.id === h || x.post === h; });
    if (!it) return;
    var bar = el("div", "pinbar"); bar.appendChild(el("strong", "", "Linked clip"));
    var all = el("button", "ghost", "Show all ✕");
    all.addEventListener("click", function () { history.replaceState(null, "", location.pathname); pin.hidden = true; pin.textContent = ""; });
    bar.appendChild(all); pin.appendChild(bar);
    var c = card(it); c.classList.add("hl"); pin.appendChild(c); pin.hidden = false;
    window.scrollTo(0, 0);
  }

  function init(data) {
    DATA = data; CATS = data.cats; ITEMS = data.items;
    HAY = ITEMS.map(function (it) { return haystack(it, CATS); });
    ITEMS.forEach(function (it) { POSTCOUNT[it.post] = (POSTCOUNT[it.post] || 0) + 1; });
    var t;
    $("#q").addEventListener("input", function (e) {
      clearTimeout(t); var v = e.target.value; t = setTimeout(function () { state.q = v; compute(); }, 120);
    });
    document.querySelectorAll(".seg button").forEach(function (b) {
      b.addEventListener("click", function () {
        state.sort = b.dataset.sort;
        document.querySelectorAll(".seg button").forEach(function (o) { o.classList.toggle("on", o === b); });
        compute();
      });
    });
    $("#shuffle").addEventListener("click", function () {
      state.order = ITEMS.map(function () { return Math.random(); }); state.sort = "random";
      document.querySelectorAll(".seg button").forEach(function (o) { o.classList.remove("on"); });
      compute(); window.scrollTo(0, 0);
    });
    new IntersectionObserver(function (es) {
      if (es[0].isIntersecting && state.shown < state.list.length) more();
    }, { rootMargin: "1200px 0px" }).observe($("#sentinel"));
    window.addEventListener("hashchange", showPinned);
    compute(); showPinned();
  }

  fetch("data.json").then(function (r) { return r.json(); }).then(init).catch(function () {
    countEl.textContent = "Could not load data.json";
  });
})(this);
