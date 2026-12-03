/* app.js - the Grok Bot app (STEP 10). Plain JS, no framework, no build step.
   Plan A: same origin /api/* with the APP_TOKEN (opened once as {URL}#t={APP_TOKEN}, kept in localStorage).
   Plan B: encrypted files <name>.enc.json (AES-256-GCM) with the key from {URL}#k={KEY}; read-only, polls every 15 s.
   FOMO links are NEVER built here: every "Open on FOMO" uses the `link` field the desk (links.py) put in the data. */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var RM = matchMedia("(prefers-reduced-motion: reduce)");
  function h(tag, a) {
    var e = document.createElement(tag), kids = Array.prototype.slice.call(arguments, 2);
    if (a) for (var k in a) { var v = a[k]; if (v == null || v === false) continue; if (k === "class") e.className = v; else if (k === "style") e.style.cssText = v; else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? "" : v); }
    (function add(list) { list.forEach(function (c) { if (Array.isArray(c)) return add(c); if (c == null || c === false) return; e.append(c.nodeType ? c : document.createTextNode(String(c))); }); })(kids);
    return e;
  }
  (function () { var rc = Element.prototype.replaceChildren; Element.prototype.replaceChildren = function () { return rc.apply(this, Array.prototype.slice.call(arguments).filter(function (x) { return x != null && x !== false; })); }; })();   // a null child must never print "null"
  var LS = { get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  /* ---------- formatting (tabular numbers everywhere via CSS; "—" instead of a made-up number) */
  function nf(n, d) { return Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function usd(n, d) { return n == null || isNaN(n) ? "—" : (n < 0 ? "-" : "") + "$" + nf(Math.abs(n), d == null ? 2 : d); }
  function spct(n, d) { return n == null || isNaN(n) ? "—" : (n > 0 ? "+" : n < 0 ? "-" : "") + nf(Math.abs(n), d == null ? 2 : d) + "%"; }
  function sign$(n) { return n == null ? "—" : (n >= 0 ? "+" : "-") + "$" + nf(Math.abs(n), 2); }
  function price(p) { if (p == null || isNaN(p)) return "—"; if (p >= 1) return "$" + nf(p, 2); if (p >= 0.01) return "$" + nf(p, 4); var z = Math.min(12, Math.max(4, -Math.floor(Math.log10(p)) + 2)); return "$" + Number(p).toFixed(z); }
  function big$(n) { if (n == null) return "—"; var a = Math.abs(n); return a >= 1e9 ? "$" + nf(n / 1e9, 2) + "B" : a >= 1e6 ? "$" + nf(n / 1e6, 2) + "M" : a >= 1e3 ? "$" + nf(n / 1e3, 1) + "K" : "$" + nf(n, 0); }
  function hm(ts) { return new Date(ts * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); }
  function hms(ts) { return new Date(ts * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }); }
  function age(min) { if (min == null) return null; return min < 60 ? Math.round(min) + "m old" : min < 2880 ? Math.floor(min / 60) + "h old" : Math.floor(min / 1440) + "d old"; }
  function short(m) { return m ? m.slice(0, 4) + "…" + m.slice(-4) : ""; }
  function skel(w, hh, extra) { return h("div", { class: "sk", style: "width:" + w + ";height:" + hh + "px;" + (extra || "") }); }
  function toast(t) { var e = $("#toast"); e.textContent = t; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { e.hidden = true; }, t.length > 40 ? 5000 : 2200); }
  function fomoBtn(link, cls, label) { return link ? h("a", { class: cls || "fomo", href: link, target: "_blank", rel: "noopener", onclick: function (e) { e.stopPropagation(); } }, label || "Open on FOMO") : null; }
  var GLYPH = { bought: "+", sold: "$", stopped: "×", rejected: "–" };

  /* ---------- odometer: changed digits roll 600 ms ease-out, 30 ms stagger; reduced motion = swap */
  function Odo(el) { this.el = el; this.s = ""; el.classList.add("odo"); }
  Odo.prototype.set = function (str, dir) {
    if (str === this.s) return; var old = this.s; this.s = str; this.el.setAttribute("aria-label", str);
    var cols = Array.from(str), oc = Array.from(old), off = cols.length - oc.length, k = 0, el = this.el, d = dir || 1;
    el.textContent = "";
    cols.forEach(function (ch, i) {
      var o = oc[i - off], span = h("span", { class: "od" }), isD = /\d/.test(ch);
      if (RM.matches || !old || o === ch || !isD) { span.append(h("span", { class: "n" }, ch)); el.append(span); return; }
      var nw = h("span", { class: "n" }, ch), ot = h("span", { class: "x" }, o == null ? "" : o); span.append(nw, ot); el.append(span);
      var delay = k++ * 30, opt = { duration: 600, easing: "ease-out", delay: delay, fill: "both" };
      nw.animate([{ transform: "translateY(" + d * 100 + "%)", opacity: 0 }, { transform: "translateY(0)", opacity: 1 }], opt);
      ot.animate([{ transform: "translateY(0)", opacity: 1 }, { transform: "translateY(" + -d * 100 + "%)", opacity: 0 }], opt).onfinish = function () { ot.remove(); };
    });
  };

  /* ---------- keys + data layer */
  var IS_SA = (window.navigator.standalone === true) || (window.matchMedia && matchMedia("(display-mode: standalone)").matches);
  /* hash without the #k= part, for routing; keepKey() re-adds the key after every navigation in a Safari tab so Add-to-Home-Screen always captures it */
  function hashPath() { return location.hash.replace(/(^#|&)k=[^&]*/g, "$1").replace(/&$/, "").replace(/^#&/, "#"); }
  function keepKey() { if (IS_SA || !key) return; var path = hashPath(); if (path === "#" || path === "") path = "#/home"; var to = path + "&k=" + key; if (location.hash !== to) history.replaceState(null, "", location.pathname + location.search + to); }
  var tok = null, key = null, MODE = null, STATE = null, fetchedAt = 0, lastGood = null, errInfo = null, retryAt = 0, failN = 0;
  (function boot() {
    var m = location.hash, t = m.match(/[#&]t=([^&]+)/), k = m.match(/[#&]k=([^&]+)/);
    if (t) LS.set("t", decodeURIComponent(t[1])); if (k) LS.set("k", k[1]);
    var standalone = IS_SA;
    /* In Safari keep #k so "Zum Home-Bildschirm" copies it (home-screen apps on iOS have their own storage); strip it inside the home-screen app. */
    if (t || (k && standalone)) history.replaceState(null, "", location.pathname + location.search + "#/home");
    tok = LS.get("t"); key = LS.get("k");
    MODE = tok && !/github\.io$/.test(location.hostname) ? "A" : key ? "B" : tok ? "A" : null;
    try { lastGood = JSON.parse(LS.get("last_state") || "null"); } catch (e) { lastGood = null; }
  })();
  function HttpErr(status, body) { var e = new Error("HTTP " + status); e.status = status; e.body = body || {}; return e; }
  function u8(s) { return Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), function (c) { return c.charCodeAt(0); }); }
  var ckey = null, bcache = {};
  async function dec(name) {
    var c = bcache[name]; if (c && Date.now() - c.t < 4000) return c.v;
    var r = await fetch(name + ".enc.json?t=" + Date.now(), { cache: "no-store" }); if (!r.ok) throw HttpErr(r.status);
    var f = await r.json(); ckey = ckey || await crypto.subtle.importKey("raw", u8(key), "AES-GCM", false, ["decrypt"]);
    var pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: u8(f.iv), additionalData: new TextEncoder().encode(name) }, ckey, u8(f.ct));
    var v = JSON.parse(new TextDecoder().decode(pt)); bcache[name] = { t: Date.now(), v: v }; return v;
  }
  async function api(path, opt) {
    opt = opt || {}; var hd = { Authorization: "Bearer " + tok }; if (opt.body) hd["Content-Type"] = "application/json";
    var r = await fetch(path, { method: opt.method || "GET", headers: hd, body: opt.body ? JSON.stringify(opt.body) : undefined, cache: "no-store" });
    var j = null; try { j = await r.json(); } catch (e) {}
    if (!r.ok) throw HttpErr(r.status, j); return j;
  }
  function none() { return HttpErr(404, { error: "not in the published data" }); }
  var Data = {
    state: function () { return MODE === "A" ? api("/api/state") : dec("state"); },
    chart: function (r) { return MODE === "A" ? api("/api/chart?range=" + r) : dec("chart-" + r); },
    activity: function (before) { return MODE === "A" ? api("/api/activity" + (before ? "?before=" + before : "")) : (before ? Promise.resolve({ rows: [], next_before: null }) : dec("activity-1")); },
    orders: function () { return MODE === "A" ? api("/api/orders") : dec("orders-1"); },
    coin: async function (m) { if (MODE === "A") return api("/api/coin/" + encodeURIComponent(m)); var c = (await dec("coins")).coins[m]; if (!c) throw none(); return c; },
    audit: async function (m) { if (MODE === "A") return api("/api/audit/" + encodeURIComponent(m)); var c = (await dec("coins")).audits[m]; if (!c) throw none(); return c; },
    decisions: async function (n) { if (MODE === "A") return api("/api/bots/" + n + "/decisions"); var b = await dec("bots"); if (!b[n]) throw none(); return b[n]; },
    account: function () { return MODE === "A" ? api("/api/account") : dec("account"); },
    settings: function () { return MODE === "A" ? api("/api/settings") : dec("settings"); },
    post: function (path, body) { if (MODE !== "A") return Promise.reject(HttpErr(0, { error: "read-only" })); return api(path, { method: "POST", body: body || {} }); }
  };
  function readOnly() { return MODE !== "A"; }
  var RO_NOTE = "Read-only on the public page (plan B). Use Telegram or the Grok Bot chat.";

  /* ---------- error row + polling */
  function setErr(e) {
    var box = $("#err");
    if (!e) { errInfo = null; box.hidden = true; return; }
    errInfo = e; box.hidden = false; renderErr();
  }
  function renderErr() {
    if (!errInfo) return; var n = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
    var last = fetchedAt ? hm(fetchedAt / 1000) : (STATE && STATE.ts ? hm(STATE.ts) : "—");
    $("#err").textContent = "Desk offline · retrying in " + n + "s · last update " + last;
  }
  var POLL = function () { return MODE === "A" ? 3000 : 15000; };
  var polling = false;
  async function pull() {
    if (polling) return; polling = true;
    try {
      var st = await Data.state(); STATE = st; lastGood = st; fetchedAt = Date.now(); failN = 0; LS.set("last_state", JSON.stringify(st));
      var stale = MODE === "B" && st.ts && Date.now() / 1000 - st.ts > 3600;
      if (stale) { retryAt = Date.now() + POLL(); setErr(new Error("stale")); } else setErr(null);
      onState(st);
    } catch (e) {
      if (MODE === "A" && e.status === 404 && key) { MODE = "B"; polling = false; return pull(); }      // static host without /api: use the published files
      failN++; retryAt = Date.now() + POLL(); setErr(e);
      if (!STATE && lastGood) { STATE = lastGood; onState(lastGood); }                                  // keep the last good numbers
    } finally { polling = false; }
    clearTimeout(pull.t); pull.t = setTimeout(pull, Math.max(1000, errInfo ? Math.max(1000, retryAt - Date.now()) : POLL()));
  }
  setInterval(function () { renderErr(); tickLive(); }, 1000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) pull(); });

  /* ---------- sheet + toast */
  function openSheet(node) { var bg = $("#sheet-bg"), s = $("#sheet"); s.replaceChildren(node); bg.hidden = false; bg.onclick = function (e) { if (e.target === bg) closeSheet(); }; }
  function closeSheet() { $("#sheet-bg").hidden = true; }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") { closeSheet(); closeSearch(); closeFull(); } });

  /* ================================================================ HOME */
  var home = { built: false };
  var RANGES = ["LIVE", "1H", "4H", "1D", "1W", "ALL"], range = LS.get("range") || "LIVE", chartAt = 0, lastBal = null;
  function homeSkeleton() {
    $("#v-home").replaceChildren(skel("230px", 84, "margin-top:8px"), skel("120px", 24, "margin-top:14px"), skel("100%", 230, "margin-top:18px;border-radius:0"), skel("100%", 200, "margin-top:20px;border-radius:22px"),
      skel("100px", 24, "margin-top:28px"), h("div", { class: "rail" }, skel("262px", 196, "flex:none;border-radius:20px"), skel("262px", 196, "flex:none;border-radius:20px")), skel("100%", 180, "margin-top:28px;border-radius:16px"));
  }
  function buildHome() {
    var hm_ = home;
    hm_.bal = h("div", { class: "big" }); hm_.odo = new Odo(hm_.bal); hm_.paper = h("span", { class: "pill paper", hidden: true }, "PAPER");
    hm_.pct = h("span"); hm_.multEl = h("span"); hm_.multO = new Odo(hm_.multEl); hm_.mult = h("span", { class: "pill mult" }, hm_.multEl);
    hm_.cv = h("canvas"); hm_.none = h("div", { class: "none", hidden: true }, "Waiting for the first trade");
    hm_.chart = new Charts.Line(hm_.cv);
    hm_.ranges = h("div", { class: "ranges" }, RANGES.map(function (r) { return h("button", { "data-r": r, class: r === range ? "on" : "", onclick: function () { range = r; LS.set("range", r); chartAt = 0; hm_.ranges.querySelectorAll("button").forEach(function (b) { b.classList.toggle("on", b.dataset.r === r); }); loadChart(); } }, r); }));
    // live screen
    hm_.imgs = [h("img", { alt: "", draggable: "false" }), h("img", { alt: "", draggable: "false" })]; hm_.front = 0;
    hm_.ph = h("div", { class: "live-ph" }, "No frame yet"); hm_.ldot = h("i", { class: "dot" }); hm_.ltxt = h("b", null, "No frame yet"); hm_.lane = h("span", null, "Idle");
    hm_.box = h("div", { class: "live-box", role: "button", "aria-label": "Open the live screen", onclick: function () { openFull(); } }, hm_.imgs, hm_.ph, h("div", { class: "live-top" }, h("span", null, hm_.ldot, hm_.ltxt), hm_.lane));
    hm_.last = h("div", { class: "live-last" });
    hm_.botsH = h("div", { class: "h2" }, h("span", null, "Bots"), h("small", null, "")); hm_.rail = h("div", { class: "rail" }); hm_.cards = {};
    hm_.actList = h("div", { class: "list" });
    hm_.dust = h("div", { class: "card dust-box", hidden: true, role: "status" });
    $("#v-home").replaceChildren(h("div", { class: "bal" }, hm_.bal, hm_.paper), h("div", { class: "bal-sub" }, hm_.pct, hm_.mult), hm_.dust,
      h("div", { class: "chart" }, hm_.cv, hm_.none), hm_.ranges, h("div", { class: "live" }, hm_.box, hm_.last), hm_.botsH, hm_.rail,
      h("div", { class: "h2" }, h("span", null, "Activity"), h("a", { href: "#/activity" }, "See all")), hm_.actList);
    hm_.built = true;
  }
  function updateHome(st) {
    var hm_ = home; if (!hm_.built) buildHome();
    var dir = lastBal != null && st.balance != null && st.balance < lastBal ? -1 : 1; lastBal = st.balance;
    hm_.odo.set(st.balance == null ? "—" : usd(st.balance), dir); hm_.paper.hidden = !st.paper;
    hm_.pct.textContent = st.today_pct == null ? "—" : spct(st.today_pct) + " today"; hm_.pct.className = st.today_pct == null ? "t3" : st.today_pct >= 0 ? "g" : "r";
    hm_.mult.hidden = st.multiplier == null; if (st.multiplier != null) hm_.multO.set(nf(st.multiplier, 2) + "×", dir);
    hm_.empty = !!st.empty; loadChart();
    var stuck = (st.positions || []).filter(function (p) { return p.dust; });
    hm_.dust.hidden = !stuck.length;
    if (stuck.length) hm_.dust.replaceChildren(h("div", { class: "r", style: "font:600 15px var(--sf)" }, "Stuck as dust"),
      stuck.map(function (p) { return h("div", { class: "sub", style: "margin-top:6px" }, (p.symbol || p.mint.slice(0, 6)) + " · " + usd(p.value_usd) + " · under FOMO's $2 minimum. The intended sell was not clicked."); }),
      h("div", { class: "sub", style: "margin-top:8px" }, "If the position is worth $2.05 again, the stop turns itself back on."));
    var run = st.bots.filter(function (b) { return b.running; }).length; hm_.botsH.lastChild.textContent = ""; hm_.botsH.firstChild.textContent = "Bots · " + run + " running";
    st.bots.forEach(function (b) { var c = hm_.cards[b.name]; if (!c) { c = hm_.cards[b.name] = h("div", { class: "bot", onclick: function () { location.hash = "#/bots"; } }); hm_.rail.append(c); } botCard(c, b, st); });
    liveLane(st); loadActivityHome();
  }
  async function loadChart() {
    var hm_ = home; if (!hm_.built || (Date.now() - chartAt < (range === "LIVE" ? 2500 : 25000) && chartAt)) return; chartAt = Date.now();
    try { var c = await Data.chart(range); hm_.chart.setData({ points: c.points, marks: c.marks.map(markLabel), start: c.start }); hm_.none.hidden = !(hm_.empty && c.points.length < 2) && c.points.length > 0; if (!hm_.none.hidden && c.points.length === 0) hm_.none.textContent = "Waiting for the first trade"; } catch (e) { chartAt = 0; }
  }
  function markLabel(m) {
    var l = m.label || m.title || "";
    if (m.kind === "stopped") { var p = (m.subtitle || "").match(/-?\d+(\.\d+)?%/); l = (p ? p[0] + " · " : "") + (m.value || ""); }
    else if (m.kind === "sold") l = (m.value || l).split(" · ")[0];
    return { t: m.t, kind: m.kind, label: l };
  }
  async function loadActivityHome() {
    try { var a = await Data.activity(); renderRows(home.actList, a.rows.slice(0, 5), "Nothing yet tonight"); } catch (e) {}
  }
  /* --- bot cards (carousel) */
  function ring(score) {
    var r = 28, c = 2 * Math.PI * r, v = score == null ? 0 : Math.max(0, Math.min(100, score)), col = score == null ? "var(--c2)" : v >= 70 ? "var(--green)" : "var(--orange)";
    var NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"); s.setAttribute("width", 64); s.setAttribute("height", 64); s.setAttribute("viewBox", "0 0 64 64");
    [["var(--c2)", c], [col, c * (1 - v / 100)]].forEach(function (x) { var k = document.createElementNS(NS, "circle"); k.setAttribute("cx", 32); k.setAttribute("cy", 32); k.setAttribute("r", r); k.setAttribute("fill", "none"); k.setAttribute("stroke", x[0]); k.setAttribute("stroke-width", 6); k.setAttribute("stroke-linecap", "round"); k.setAttribute("stroke-dasharray", c); k.setAttribute("stroke-dashoffset", x[1]); s.append(k); });
    return h("div", { class: "ring" }, s, h("b", null, score == null ? "—" : String(Math.round(score))));
  }
  function orderLine(o) {
    if (!o) return { text: "No orders yet", cls: "t3" };
    var sym = o.symbol || short(o.mint), buy = o.side === "buy", ck = o.checks || {}, vals = [ck.screen, ck.api, ck.chain].filter(function (x) { return x != null; });
    var ver = vals.length >= 2 && vals.every(Boolean);
    if (o.status === "done") return { text: (buy ? "Bought " : "Sold ") + sym + " · " + usd(o.fill_usd != null ? o.fill_usd : o.usd) + (ver ? " · verified" : ""), cls: "", ok: true, ver: ver };
    if (o.status === "unverified") return { text: "Unverified: " + sym + ", check FOMO", cls: "o" };
    if (o.status === "failed") return { text: (buy ? "Buy " : "Sell ") + sym + " failed" + (o.error ? " · " + o.error : ""), cls: "r" };
    return { text: o.status === "verifying" ? "Verifying…" : "Clicking " + (buy ? "Buy" : "Sell") + "...", cls: "", busy: true };
  }
  function botCard(c, b, st) {
    var col = b.color, head = h("div", { class: "bot-h" }, h("i", { class: "dot", style: "background:" + (b.paused ? "var(--t3)" : col) }), h("span", { style: "color:" + col }, b.name[0].toUpperCase() + b.name.slice(1)), b.paused ? h("span", { class: "sub" }, "Paused") : null), body = [];
    if (b.name === "scanner") {
      body.push(h("div", { class: "bot-big" }, b.label), h("div", { class: "feed" }, (b.feed || []).slice(0, 5).map(function (f) { var pass = f.verdict === "pass"; return h("div", { class: pass ? "ok" : "kill" }, h("b", null, f.symbol || short(f.mint)), h("span", null, pass ? "→ Analyst" : (f.reason || f.verdict || ""))); })));
      if (!(b.feed || []).length) body.push(h("div", { class: "sub" }, "Watching new pools"));
    } else if (b.name === "analyst") {
      var l = b.last;
      body.push(h("div", { class: "bot-big" }, b.label));
      if (l) body.push(h("div", { style: "display:flex;gap:12px;align-items:center" }, ring(l.score), h("div", { class: "grow" }, h("div", { class: "ttl" }, l.symbol || short(l.mint)), h("div", { class: "sub" }, l.social_pts != null ? "Social +" + l.social_pts : "Social: off"))), h("div", { class: "strips" }, l.layers.map(function (x) { return h("i", { class: "strip " + (x === true ? "ok" : x === false ? "bad" : "") }); })));
      else body.push(h("div", { class: "sub" }, "Nothing taken apart yet"));
    } else if (b.name === "brain") {
      var z = b.sizing, bt = (b.below_text || "").replace(/= 50% size$/, "= half size");
      body.push(h("div", { class: "bot-big" }, b.label), h("div", { style: "font:600 22px var(--sfd)" }, z && z.full_usd != null ? usd(z.full_usd) + " · " + nf(z.full_pct_of_cash, z.full_pct_of_cash % 1 ? 1 : 0) + "% of cash" : "—"), h("div", { class: "sub" }, b.full_text), h("div", { class: "sub" }, bt));
    } else if (b.name === "executor") {
      var o = st.last_order, ol = orderLine(o), w = (b.waiting || [])[0];
      body.push(h("div", { class: "bot-big" }, b.label));
      if (ol.busy) body.push(h("div", { class: "bar" }, h("i", { class: "wait" })), h("div", { class: "sub" }, ol.text));
      else if (w) body.push(h("div", { class: "bar" }, h("i", { class: "wait" })), h("div", { class: "sub" }, "Waiting for a dip -" + b.dip_pct + "%" + (w.symbol ? " · " + w.symbol : "")));
      else body.push(h("div", { class: "bar" }, h("i", { style: "width:" + (ol.ok ? 100 : 0) + "%" })), h("div", { class: "sub " + (ol.ok ? "g" : ol.cls) }, o ? (ol.ok ? "✓ " + ol.text : ol.text) : "Waiting for a dip -" + b.dip_pct + "%"));
    } else if (b.name === "risk") {
      body.push(h("div", { class: "bot-big" }, b.label), h("div", { style: "display:flex;gap:8px;flex-wrap:wrap" }, h("span", { class: "pillm red" }, "stop " + b.stop_pct + "%"), h("span", { class: "pillm green" }, "trail " + b.trail_pct + "%")), h("div", { class: "sub" }, b.open_positions + " open" + (b.no_buys ? " · no buys: " + b.no_buys : "")));
    }
    c.replaceChildren.apply(c, [head].concat(body));
  }
  /* --- live screen */
  var frameAt = 0, frameAge = null, framePaused = false;
  function liveLane(st) {
    var hm_ = home, o = st.last_order, busy = o && ["queued", "clicking", "verifying"].indexOf(o.status) >= 0, ex = st.bots.filter(function (b) { return b.name === "executor"; })[0];
    if (busy) { var who = o.bot === "risk" ? "risk" : "executor", c = o.bot === "risk" ? "var(--pink)" : "var(--green)"; hm_.lane.textContent = (who[0].toUpperCase() + who.slice(1)) + " · " + (o.side === "buy" ? "buying" : "selling"); hm_.lane.style.color = c; }
    else { hm_.lane.textContent = "Idle"; hm_.lane.style.color = "var(--t2)"; }
    var ol = orderLine(o), ck = o && o.checks || {}, lab = [["screen", ck.screen], ["api", ck.api], ["chain", ck.chain]];
    hm_.last.replaceChildren(h("span", { class: ol.cls }, ol.text), o ? h("span", { class: "checks", "aria-label": "checks: screen, api, chain" }, lab.map(function (x) { return h("i", { class: "chk " + (x[1] === true ? "ok" : x[1] === false ? "bad" : ""), title: x[0] }, x[1] === true ? "✓" : x[1] === false ? "✕" : "–"); })) : null);
    framePaused = !!(st.screen && st.screen.paused); frameAge = st.screen && st.screen.available ? st.screen.age_s : null; frameAt = Date.now(); tickLive();
  }
  function tickLive() {
    var hm_ = home; if (!hm_.built) return;
    var a = frameAge == null ? null : frameAge + (Date.now() - frameAt) / 1000;
    if (framePaused) { hm_.ldot.className = "dot"; hm_.ltxt.textContent = "Paused · private"; hm_.ph.textContent = "Paused · private"; hm_.ph.hidden = false; return; }          /* STEP 14: no frames while a login or withdraw form is open */
    if (a == null) { hm_.ldot.className = "dot"; hm_.ltxt.textContent = "No frame yet"; hm_.ph.textContent = "No frame yet"; hm_.ph.hidden = false; }
    else if (a < 5) { hm_.ldot.className = "dot red"; hm_.ltxt.textContent = "Live · Bot's computer"; hm_.ph.hidden = true; }
    else { hm_.ldot.className = "dot"; hm_.ltxt.textContent = "Last frame " + hms(Date.now() / 1000 - a); hm_.ph.hidden = true; }
    if (a != null && (location.hash === "" || location.hash.indexOf("#/home") === 0) && !document.hidden && Date.now() - (tickLive.last || 0) >= (MODE === "A" ? 1000 : 15000)) { tickLive.last = Date.now(); nextFrame(hm_.imgs, hm_, "front"); }
  }
  function frameUrl() { return MODE === "A" ? "/api/screen.jpg?t=" + encodeURIComponent(tok) + "&n=" + Date.now() : "screen.jpg?n=" + Date.now(); }
  function nextFrame(imgs, holder, k) {                                     // double buffered: the new frame loads hidden, then swaps; never flashes
    var url = frameUrl(), p = new Image(); p.onload = function () { var f = holder[k], n = imgs[1 - f]; n.src = url; n.classList.add("on"); imgs[f].classList.remove("on"); holder[k] = 1 - f; }; p.src = url;
  }
  function lanePair() { var o = STATE && STATE.last_order; return o ? { link: o.link, sym: o.symbol } : null; }
  function openFull() {
    var box = $("#full"), z = { f: 0 }, imgs = [h("img", { alt: "", draggable: "false" }), h("img", { alt: "", draggable: "false" })], img = imgs[0], sc = 1, tx = 0, ty = 0, ptrs = {}, d0 = 0, s0 = 1, lastTap = 0;
    var stage = h("div", { class: "stage" }, imgs), lp = lanePair();
    function apply() { stage.style.transform = "translate(" + tx + "px," + ty + "px) scale(" + sc + ")"; }
    stage.addEventListener("pointerdown", function (e) { stage.setPointerCapture(e.pointerId); ptrs[e.pointerId] = { x: e.clientX, y: e.clientY }; var ks = Object.keys(ptrs); if (ks.length === 2) { d0 = Math.hypot(ptrs[ks[0]].x - ptrs[ks[1]].x, ptrs[ks[0]].y - ptrs[ks[1]].y); s0 = sc; } if (Date.now() - lastTap < 280 && ks.length === 1) { sc = 1; tx = ty = 0; apply(); } lastTap = Date.now(); });
    stage.addEventListener("pointermove", function (e) { var p = ptrs[e.pointerId]; if (!p) return; var ks = Object.keys(ptrs);
      if (ks.length === 2) { ptrs[e.pointerId] = { x: e.clientX, y: e.clientY }; var d = Math.hypot(ptrs[ks[0]].x - ptrs[ks[1]].x, ptrs[ks[0]].y - ptrs[ks[1]].y); sc = Math.max(1, Math.min(6, s0 * d / (d0 || 1))); apply(); }
      else if (sc > 1) { tx += e.clientX - p.x; ty += e.clientY - p.y; ptrs[e.pointerId] = { x: e.clientX, y: e.clientY }; apply(); } });
    function up(e) { delete ptrs[e.pointerId]; if (sc === 1) { tx = ty = 0; apply(); } }
    stage.addEventListener("pointerup", up); stage.addEventListener("pointercancel", up);
    box.replaceChildren(h("button", { class: "icon-btn x", "aria-label": "Close", onclick: closeFull }, "✕"), stage, h("div", { class: "bot-bar" }, lp && lp.link ? h("a", { class: "btn blue", href: lp.link, target: "_blank", rel: "noopener" }, "Open on FOMO") : null));
    box.hidden = false; openFull.timer = setInterval(function () { if (frameAge != null) nextFrame(imgs, z, "f"); }, MODE === "A" ? 1000 : 15000); if (frameAge != null) nextFrame(imgs, z, "f");
    if (frameAge == null) stage.append(h("div", { class: "live-ph" }, "No frame yet"));
  }
  function closeFull() { clearInterval(openFull.timer); $("#full").hidden = true; $("#full").replaceChildren(); }

  /* ================================================================ ROWS (Activity) */
  function actRow(r) {
    var money = r.kind === "sold" ? (r.value && r.value[0] === "-" ? "r" : "g") : r.kind === "stopped" ? "r" : r.kind === "rejected" ? "t3" : "";
    var go = function () { location.hash = (r.opens === "audit" ? "#/audit/" : "#/coin/") + r.mint; };
    return h("div", { class: "row", style: "align-items:flex-start", role: "link", tabindex: "0", onclick: go },
      h("div", { class: "av " + r.kind, style: "margin-top:2px" }, GLYPH[r.kind] || "•"),
      h("div", { class: "grow" }, h("div", { class: "ttl" }, r.title), h("div", { class: "sub" }, r.subtitle || ""), r.link ? fomoBtn(r.link) : null),
      h("div", { class: "val " + money, style: "margin-top:2px" }, r.kind === "rejected" ? "Skipped" : (r.value || "")));
  }
  function renderRows(list, rows, emptyText) {
    if (!rows.length) { list.replaceChildren(h("div", { class: "empty", style: "padding:28px 16px" }, emptyText)); return; }
    list.replaceChildren.apply(list, rows.map(actRow));
  }

  /* ================================================================ BOTS TAB */
  var botsV = { built: false, dec: {}, decAt: {} };
  function updateBots(st) {
    var el = $("#v-bots"); if (!botsV.built) { el.replaceChildren(h("div", { class: "h2", style: "margin-top:6px" }, h("span", null, "Bots"), h("small", null, "")), h("div", { id: "bots-list" })); botsV.built = true; }
    el.firstChild.lastChild.textContent = st.bots.filter(function (b) { return b.running; }).length + " running";
    var list = $("#bots-list", el);
    st.bots.forEach(function (b) {
      var c = botsV[b.name]; if (!c) { c = botsV[b.name] = h("div", { class: "bcard" }); list.append(c); }
      var locked = b.name === "risk" && !b.lockable, sw = h("button", { class: "sw" + (b.paused ? "" : " on"), role: "switch", "aria-checked": String(!b.paused), "aria-label": "Pause " + b.name, disabled: locked || readOnly(),
        onclick: async function () { try { await Data.post("/api/bots/" + b.name + "/" + (b.paused ? "resume" : "pause")); pull(); } catch (e) { toast(e.status === 409 ? "Risk is locked while a position is open" : e.status === 0 ? RO_NOTE : (e.body && e.body.error) || "Failed"); } } });
      var rows = botsV.dec[b.name] || [], today = b.count != null ? b.count : (b.open_positions != null ? b.open_positions : 0);
      c.replaceChildren(h("div", { class: "bcard-h" }, h("i", { class: "dot " + (b.paused ? "" : b.running ? "green" : "red") }), h("div", { class: "grow" }, h("b", { style: "color:" + b.color }, b.name[0].toUpperCase() + b.name.slice(1)),
        h("div", { class: "sub" }, (b.paused ? "Paused" : b.running ? "Running" : "No heartbeat") + " · " + (b.name === "risk" ? today + " open" : today + " today"))), sw),
        locked ? h("div", { class: "sub", style: "margin-top:8px" }, "Locked while a position is open") : readOnly() ? h("div", { class: "sub", style: "margin-top:8px" }, RO_NOTE) : null,
        h("div", { style: "margin-top:10px" }, rows.length ? rows.map(decRow) : h("div", { class: "sub", style: "padding:10px 0" }, botsV.dec[b.name] ? "No decisions yet" : "Loading…")),
        h("button", { class: "btn full", style: "margin-top:10px", onclick: function () { location.hash = "#/account/" + b.name; } }, "Settings"));
      if (!botsV.decAt[b.name] || Date.now() - botsV.decAt[b.name] > 8000) { botsV.decAt[b.name] = Date.now(); Data.decisions(b.name).then(function (d) { botsV.dec[b.name] = d.rows.slice(0, 20); if (location.hash.indexOf("#/bots") === 0) updateBots(STATE); }).catch(function () { botsV.dec[b.name] = botsV.dec[b.name] || []; }); }
    });
  }
  function decRow(r) {
    var cls = r.outcome === "pass" || r.outcome === "done" || r.outcome === "sized" ? "g" : r.outcome === "failed" || r.outcome === "reject" || r.outcome === "skip" ? "r" : "t3";
    return h("div", { class: "dec" }, h("span", { class: "grow" }, h("b", { style: "font-weight:600" }, (r.symbol || short(r.mint)) + " "), h("span", { class: cls }, r.text || r.outcome || "")), fomoBtn(r.link, "fomo", "FOMO"));
  }

  /* ================================================================ ACTIVITY TAB */
  var act = { built: false, rows: [], next: null, busy: false };
  async function updateActivity() {
    var el = $("#v-activity");
    if (!act.built) { act.list = h("div", { class: "list" }); act.more = h("button", { class: "btn full", style: "margin:14px 0", onclick: loadMore }, "Load more"); act.more.hidden = true;
      el.replaceChildren(h("div", { class: "h2", style: "margin-top:6px" }, h("span", null, "Activity")), act.list, act.more); act.built = true; act.list.replaceChildren(skel("100%", 220, "border-radius:16px")); }
    try { var a = await Data.activity(); act.rows = a.rows; act.next = a.next_before; renderRows(act.list, act.rows, "Nothing yet tonight"); act.more.hidden = !act.next; } catch (e) { if (!act.rows.length) act.list.replaceChildren(h("div", { class: "empty" }, "Nothing yet tonight")); }
  }
  async function loadMore() {
    if (!act.next || act.busy) return; act.busy = true;
    try { var a = await Data.activity(act.next); act.rows = act.rows.concat(a.rows); act.next = a.next_before; renderRows(act.list, act.rows, ""); act.more.hidden = !act.next; } finally { act.busy = false; }
  }

  /* ================================================================ ACCOUNT TAB */
  var accV = { built: false };
  async function updateAccount(group) {
    var el = $("#v-account"); if (!accV.built) { el.replaceChildren(h("div", { class: "h2", style: "margin-top:6px" }, h("span", null, "Account")), skel("100%", 160, "border-radius:16px"), skel("100%", 240, "margin-top:16px;border-radius:16px")); accV.built = true; }
    try {
      var r = await Promise.all([Data.account(), Data.settings()]); accV.acc = r[0]; accV.set = r[1]; renderAccount(group);
    } catch (e) { if (!accV.rendered) el.replaceChildren(h("div", { class: "empty" }, "Could not load the account · retrying")); }
  }
  function setting(k, spec, ro) {
    var label = k.split(".").pop().replace(/_/g, " "); label = label[0].toUpperCase() + label.slice(1);
    var alabel = (k.indexOf(".") > 0 ? k.split(".")[0][0].toUpperCase() + k.split(".")[0].slice(1) + " " : "Desk ") + label.toLowerCase();      /* "Risk stop pct": unique for screen readers (Max top10 pct exists in two bots) */
    var commit = async function (v) { try { var res = await Data.post("/api/settings", { settings: (function () { var o = {}; o[k] = v; return o; })() }); accV.set = res.settings; toast(res.changed.length ? "Saved" : "Unchanged"); pull(); } catch (e) { toast(e.status === 0 ? RO_NOTE : (e.body && e.body.errors && e.body.errors[k]) || (e.body && e.body.error) || "Failed"); updateAccount(); } };
    if (spec.kind === "bool") { var sw = h("button", { class: "sw" + (spec.value ? " on" : ""), role: "switch", "aria-checked": String(!!spec.value), disabled: ro, onclick: function () { commit(!spec.value); } }); return h("div", { class: "set" }, h("div", { class: "set-h" }, h("label", null, label), sw)); }
    if (spec.kind === "string" && spec.enum) {
      var sg = h("div", { class: "seg", style: "flex:1" }, spec.enum.map(function (v) { return h("button", { class: v === spec.value ? "on" : "", disabled: ro, onclick: function () { commit(v); } }, v); }));
      return h("div", { class: "set" }, h("div", { class: "set-h" }, h("label", null, label)), sg);
    }
    if (spec.kind === "string") {
      var ip = h("input", { class: "txt", type: "text", value: spec.value == null ? "" : String(spec.value), disabled: ro, "aria-label": alabel, autocapitalize: "off", autocorrect: "off", spellcheck: "false" });
      ip.addEventListener("change", function () { commit(ip.value); }); return h("div", { class: "set" }, h("div", { class: "set-h" }, h("label", null, label), ip));
    }
    var lo = spec.min, hi = spec.max, isInt = spec.kind === "int", log = lo > 0 && hi / lo >= 1000;
    var toS = function (v) { return log ? Math.round(1000 * (Math.log(v) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))) : Math.round(1000 * (v - lo) / (hi - lo)); };
    var fromS = function (s) { var v = log ? Math.exp(Math.log(lo) + (Math.log(hi) - Math.log(lo)) * s / 1000) : lo + (hi - lo) * s / 1000; v = isInt ? Math.round(v) : Number(v.toPrecision(3)); return Math.min(hi, Math.max(lo, v)); };
    var num = h("input", { class: "num", type: "text", inputmode: "decimal", value: String(spec.value), disabled: ro, "aria-label": alabel + " exact value" });
    var sl = h("input", { type: "range", min: 0, max: 1000, step: 1, value: toS(Math.min(hi, Math.max(lo, spec.value))), disabled: ro, "aria-label": alabel + " slider" });
    sl.addEventListener("input", function () { num.value = String(fromS(+sl.value)); });
    sl.addEventListener("change", function () { commit(Number(num.value)); });
    num.addEventListener("change", function () { var v = Number(num.value.replace(",", ".")); if (isNaN(v)) { num.value = String(spec.value); return; } sl.value = toS(Math.min(hi, Math.max(lo, v))); commit(v); });
    return h("div", { class: "set" }, h("div", { class: "set-h" }, h("label", null, label), num), sl, h("div", { class: "set-h sub" }, h("span", null, String(lo)), h("span", null, "default " + spec.default), h("span", null, String(hi))));
  }
  var openSet = {};
  var SKIP = { mode: 1, paper_start_cash: 1, fomo_handle: 1, "picks.every": 1, "picks.time": 1 };
  function renderAccount(openGroup) {
    var el = $("#v-account"), a = accV.acc, st = accV.set, ro = readOnly() || a.read_only, S = function (k) { var g = st.groups[k.indexOf(".") > 0 ? k.split(".")[0] : "desk"]; return g && g[k] ? g[k].value : null; };
    var sec = function (cap, node) { return h("div", { class: "grp" }, cap ? h("div", { class: "cap" }, cap) : null, node); };
    var mode = h("div", { class: "seg" }, ["PAPER", "LIVE"].map(function (m) { return h("button", { class: a.mode === m ? "on" : "", disabled: ro && m !== a.mode, onclick: function () { if (m === a.mode) return; m === "LIVE" ? liveSheet() : setMode("PAPER"); } }, m); }));
    var cash = h("input", { class: "num", type: "text", inputmode: "decimal", value: String(S("paper_start_cash") == null ? "" : S("paper_start_cash")), disabled: ro, "aria-label": "PAPER start cash" });
    cash.addEventListener("change", async function () { var v = Number(cash.value.replace(",", ".")); try { await Data.post("/api/settings", { settings: { paper_start_cash: v } }); toast("Saved"); pull(); } catch (e) { toast((e.body && e.body.errors && e.body.errors.paper_start_cash) || (e.status === 0 ? RO_NOTE : "Failed")); updateAccount(); } });
    var handle = h("input", { class: "txt", type: "text", value: a.fomo_handle || "", placeholder: "@handle", disabled: ro, autocapitalize: "off", spellcheck: "false", "aria-label": "FOMO handle" });
    handle.addEventListener("change", async function () { try { await Data.post("/api/settings", { settings: { fomo_handle: handle.value } }); toast("Saved"); updateAccount(); } catch (e) { toast(e.status === 0 ? RO_NOTE : "Failed"); } });
    var picks = a.copy_picks_setting || { every: S("picks.every") || "off", time: S("picks.time") || "08:00" };
    var pk = h("div", { class: "seg" }, ["off", "24h", "12h", "6h"].map(function (v) { return h("button", { class: picks.every === v ? "on" : "", disabled: ro, onclick: async function () { try { await Data.post("/api/settings", { settings: { "picks.every": v } }); updateAccount(); } catch (e) { toast(e.status === 0 ? RO_NOTE : "Failed"); } } }, v); }));
    var pt = h("input", { class: "txt", type: "time", value: picks.time, disabled: ro, "aria-label": "Copy picks time" });
    pt.addEventListener("change", async function () { try { await Data.post("/api/settings", { settings: { "picks.time": pt.value } }); toast("Saved"); } catch (e) { toast(e.status === 0 ? RO_NOTE : "Failed"); } });
    var tgOn = a.push && a.push.telegram, wpOn = a.push && a.push.subscriptions > 0, here = accV.pushHere;
    var order = ["scanner", "analyst", "social", "brain", "executor", "risk", "desk"], groups = Object.keys(st.groups).sort(function (x, y) { var i = order.indexOf(x), j = order.indexOf(y); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || (x < y ? -1 : 1); });
    var gEls = groups.map(function (g) {
      var keys = Object.keys(st.groups[g]).filter(function (k) { return !SKIP[k]; }); if (!keys.length) return null;
      var d = h("details", { class: "grp", id: "set-" + g }, h("summary", { class: "cap", style: "min-height:44px;display:flex;align-items:center;margin:0 14px;font:600 17px var(--sf);color:" + (({ scanner: "var(--cyan)", analyst: "var(--yellow)", brain: "var(--purple)", executor: "var(--green)", risk: "var(--pink)" })[g] || "var(--t1)") }, g === "desk" ? "Desk" : g[0].toUpperCase() + g.slice(1)),
        h("div", { class: "list" }, keys.map(function (k) { return setting(k, st.groups[g][k], ro); })));
      if (openGroup === g) openSet[g] = true;
      if (openSet[g]) d.open = true;
      d.addEventListener("toggle", function () { openSet[g] = d.open; });      /* a refused value re-draws the tab: the group you were editing stays open */
      return d;
    });
    el.replaceChildren.apply(el, [
      h("div", { class: "h2", style: "margin-top:6px" }, h("span", null, "Account"), a.paper ? h("span", { class: "pill paper" }, "PAPER") : null),
      ro ? h("div", { class: "card", style: "padding:12px 14px;margin-bottom:6px" }, h("div", { class: "sub" }, a.writes || RO_NOTE)) : null,
      sec("Mode", h("div", null, mode, h("div", { class: "sub", style: "margin:6px 14px 0" }, a.paper ? "PAPER: nothing real is bought. LIVE needs you to type LIVE." : "LIVE: real money."))),
      sec("PAPER cash", h("div", { class: "list" }, h("div", { class: "row" }, h("div", { class: "grow" }, "Start cash"), cash))),
      sec("FOMO", h("div", { class: "list" }, h("div", { class: "row" }, h("div", { class: "grow" }, "Handle"), handle),
        a.profile_url ? h("a", { class: "row", href: a.profile_url, target: "_blank", rel: "noopener", style: "color:var(--t1)" }, h("div", { class: "grow" }, "Your FOMO profile"), h("span", { class: "t3" }, "›")) : h("div", { class: "row" }, h("div", { class: "grow t3" }, "Your FOMO profile · set your handle")),
        h("button", { class: "row", onclick: function () { invite(a.invite_url || a.signup_url); } }, h("div", { class: "grow" }, "Invite a friend"), h("span", { class: "t3" }, "Share ›")))),
      sec("Copy picks", h("div", null, pk, h("div", { class: "list", style: "margin-top:8px" }, h("div", { class: "row" }, h("div", { class: "grow" }, "Time"), pt)))),
      sec("Push", h("div", { class: "list" },
        h("div", { class: "row" }, h("div", { class: "grow" }, "Telegram"), h("span", { class: tgOn ? "g" : "t3" }, tgOn ? "Connected" : "Not connected")),
        h("div", { class: "row" }, h("div", { class: "grow" }, "Web push", h("div", { class: "sub" }, a.push && a.push.note || "")), h("span", { class: wpOn ? "g" : "t3" }, wpOn ? "Connected" : "Not connected")),
        h("button", { class: "row", disabled: ro || !a.push || !a.push.vapid_public_key, onclick: function () { enablePush(a.push.vapid_public_key); } }, h("div", { class: "grow" }, "Enable notifications", h("div", { class: "sub" }, MODE === "B" ? "Plan B: Telegram only" : "Home screen only")), h("span", { class: "t3" }, here ? "On" : "›")),
        h("button", { class: "row", onclick: sendTest }, h("div", { class: "grow" }, "Send test push"), h("span", { class: "t3" }, "›")))),
      sec("Computer", h("div", { class: "list" }, h("button", { class: "row", onclick: function () { openFull(); } }, h("div", { class: "grow" }, "Watch in Grok Bot", h("div", { class: "sub" }, "Opens your own computer preview")), h("span", { class: "t3" }, "›")))),
      sec("Settings", h("div", { class: "sub", style: "margin:0 14px" }, "Every setting, per bot. Slider and exact number."))].concat(gEls.filter(Boolean)).filter(Boolean));
    accV.rendered = true; if (openGroup) { var t = $("#set-" + openGroup); if (t) t.scrollIntoView({ block: "start" }); }
  }
  async function setMode(m, confirm) { try { await Data.post("/api/mode", confirm ? { mode: m, confirm: confirm } : { mode: m }); toast("Mode: " + m); closeSheet(); pull(); updateAccount(); } catch (e) { var un = e.body && e.body.unmet; showSheetError(un ? un.join(" · ") : (e.body && e.body.error) || (e.status === 0 ? RO_NOTE : "Failed")); } }
  function showSheetError(t) { var s = $("#sheet-err"); if (s) { s.textContent = t; s.hidden = false; } else toast(t); }
  function liveSheet() {
    var ip = h("input", { class: "txt", style: "width:100%;height:48px;font-size:18px", type: "text", placeholder: "LIVE", autocapitalize: "characters", autocorrect: "off", spellcheck: "false", "aria-label": "Type LIVE" }), go = h("button", { class: "btn red full", disabled: true, style: "margin-top:12px", onclick: function () { setMode("LIVE", "LIVE"); } }, "Switch to LIVE");
    ip.addEventListener("input", function () { go.disabled = ip.value !== "LIVE"; });
    openSheet(h("div", null, h("h3", null, "Switch to LIVE"), h("div", { class: "sub", style: "margin-bottom:12px" }, "Real money. Type LIVE to confirm. The desk refuses until its checks are done."), ip, h("div", { id: "sheet-err", class: "r", style: "margin-top:10px", hidden: true }), go, h("button", { class: "btn full", style: "margin-top:8px", onclick: closeSheet }, "Cancel")));
  }
  async function invite(url) {
    if (!url) return toast("No invite link");
    if (navigator.share) { try { await navigator.share({ url: url, title: "Grok Bot" }); return; } catch (e) { if (e && e.name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(url); toast("Link copied"); } catch (e) { var t = h("input", { value: url, style: "position:fixed;opacity:0" }); document.body.append(t); t.select(); try { document.execCommand("copy"); toast("Link copied"); } catch (x) { toast(url); } t.remove(); }
  }
  async function sendTest() { try { var r = await Data.post("/api/push/test"); toast(r.sent && (r.sent.webpush || r.sent.telegram) ? "Test push sent" : "Test push queued · no channel connected"); } catch (e) { toast(e.status === 0 ? RO_NOTE : "Failed"); } }
  async function enablePush(vapid) {
    var standalone = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
    if (!standalone) return toast("Add to Home Screen first");
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return toast("This browser has no web push");
    try {
      var perm = await Notification.requestPermission(); if (perm !== "granted") return toast("Notifications not allowed");
      var reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(vapid) });
      await Data.post("/api/push", sub.toJSON()); accV.pushHere = true; toast("Notifications on"); updateAccount();
    } catch (e) { toast("Could not enable notifications"); }
  }

  /* ================================================================ DETAIL: COIN + AUDIT */
  var dt = { id: 0 };
  function backBtn() { return h("button", { class: "back", onclick: function () { if (history.length > 1) history.back(); else location.hash = "#/home"; } }, "‹ Back"); }
  async function showCoin(mint) {
    var id = ++dt.id, el = $("#v-detail"), cv = h("canvas"), chart = new Charts.Candles(cv), priceEl = h("div", { class: "price" }), po = new Odo(priceEl);
    el.replaceChildren(backBtn(), skel("60%", 28), skel("100%", 64, "margin-top:12px"), skel("100%", 230, "margin-top:14px"), skel("100%", 80, "margin-top:14px"));
    async function load() {
      var c, au = null;
      try { c = await Data.coin(mint); } catch (e) { if (id !== dt.id) return; el.replaceChildren(backBtn(), h("div", { class: "empty" }, e.status === 404 ? "The desk has not seen this coin yet" : "Desk offline · retrying")); if (e.status !== 404) setTimeout(load, 5000); return; }
      if (id !== dt.id) return; try { au = await Data.audit(mint); } catch (e) {}
      var p = c.position, pnl = c.since_entry_pct, up = pnl != null && pnl >= 0;
      var shield = c.shield || (au && au.shield), sh = shield ? h("button", { class: "chipbtn", onclick: function () { location.hash = "#/audit/" + mint; }, "aria-label": "Open audit, " + shield }, h("span", { class: "chip " + (shield === "8/8" ? "" : "warn") }, "🛡 " + shield)) : null;
      if (!el.dataset.coin || el.dataset.coin !== mint) {
        el.dataset.coin = mint;
        el.replaceChildren(backBtn(), h("div", { id: "coin-head" }), priceEl, h("div", { id: "coin-since", style: "font:600 17px var(--sf);margin-top:6px" }), h("div", { class: "cbox" }, cv), h("div", { id: "coin-stats" }), h("div", { id: "coin-pos" }), h("div", { id: "coin-btns" }));
      }
      $("#coin-head", el).replaceChildren(h("div", { style: "display:flex;align-items:center;gap:8px" }, h("div", { class: "grow" }, h("div", { style: "font:700 24px var(--sf)" }, c.name || c.symbol || short(mint)), h("div", { class: "sub" }, [c.symbol || short(mint), "Solana", age(c.age_min)].filter(Boolean).join(" · "))), c.paper ? h("span", { class: "pill paper" }, "PAPER") : null, sh));
      po.set(price(c.price), up ? 1 : -1);
      $("#coin-since", el).replaceChildren(h("span", { class: pnl == null ? "t3" : up ? "g" : "r" }, pnl == null ? "No entry yet" : (up ? "▲ " : "▼ ") + nf(Math.abs(pnl), 2) + "% since entry"));
      chart.setData({ candles: c.candles || [], exit: c.exit_line });
      $("#coin-stats", el).replaceChildren(h("div", { class: "stats" }, [["Market cap", big$(c.market_cap)], ["Liquidity", big$(c.liquidity_usd)], ["Holders", c.holders == null ? "—" : nf(c.holders, 0)]].map(function (x) { return h("div", { class: "stat" }, h("span", { class: "sub" }, x[0]), h("b", null, x[1])); })));
      $("#coin-pos", el).replaceChildren(p ? h("div", { class: "card", style: "padding:14px;margin-top:14px" }, h("div", { style: "font:600 17px var(--sf)" }, p.open ? (p.dust ? "Stuck as dust · " + usd(p.value_usd != null ? p.value_usd : p.size_usd) : "Your position · " + usd(p.size_usd) + " in · Executor") : "Closed position · " + usd(p.size_usd) + " in"),
        h("div", { class: "sub", style: "margin-top:4px" }, p.dust ? ((p.dust_reason || "Under FOMO's $2 minimum. The intended sell was not clicked.") + " If it is worth $2.05 again, the stop turns itself back on.") : (p.open ? (p.stop_price != null ? "Exit line " + price(p.stop_price) : "") : (p.exit_reason || "") + (p.pnl_usd != null ? " · " + sign$(p.pnl_usd) : "")))) : null);
      var sell = h("button", { class: "btn red", disabled: !(p && p.open), onclick: function () { sellSheet(mint, c); } }, p && p.dust ? "Still under $2?" : "Sell now");
      $("#coin-btns", el).replaceChildren(h("div", { class: "btns" }, c.link ? h("a", { class: "btn", href: c.link, target: "_blank", rel: "noopener", style: "color:var(--t1)" }, "Open on FOMO") : h("span", { class: "btn", style: "opacity:.4" }, "Open on FOMO"), sell));
      if (id === dt.id) { clearTimeout(dt.t); dt.t = setTimeout(function () { if (id === dt.id && location.hash.indexOf("#/coin/") === 0) load(); }, POLL()); }
    }
    load();
  }
  function sellSheet(mint, c) {
    var pct = 100, seg = h("div", { class: "seg" }), go = h("button", { class: "btn red full", style: "margin-top:14px" }, "Confirm sell"), msg = h("div", { class: "sub", style: "margin-top:10px" });
    [25, 50, 100].forEach(function (v) { seg.append(h("button", { class: v === pct ? "on" : "", onclick: function () { pct = v; seg.querySelectorAll("button").forEach(function (b) { b.classList.toggle("on", b.textContent === v + "%"); }); } }, v + "%")); });
    if (readOnly()) { go.disabled = true; msg.textContent = RO_NOTE; }
    go.onclick = async function () {
      go.disabled = true; msg.textContent = "Queued · the Executor clicks it…";
      try { await Data.post("/api/sell/" + encodeURIComponent(mint), { pct: pct, confirm: true }); closeSheet(); toast("Sell " + pct + "% queued"); pull(); } catch (e) { go.disabled = false; msg.textContent = e.status === 0 ? RO_NOTE : (e.body && (e.body.error || e.body.reason)) || "Failed"; msg.className = "r sub"; }
    };
    openSheet(h("div", null, h("h3", null, "Sell " + (c.symbol || short(mint))), seg, msg, go, h("button", { class: "btn full", style: "margin-top:8px", onclick: closeSheet }, "Cancel")));
  }
  async function showAudit(mint) {
    var id = ++dt.id, el = $("#v-detail"); delete el.dataset.coin;
    el.replaceChildren(backBtn(), skel("50%", 28), skel("100%", 150, "margin-top:16px"), skel("100%", 260, "margin-top:16px"));
    var a; try { a = await Data.audit(mint); } catch (e) { if (id === dt.id) el.replaceChildren(backBtn(), h("div", { class: "empty" }, e.status === 404 ? "No audit for this coin yet" : "Desk offline · retrying")); return; }
    if (id !== dt.id) return;
    var discs = a.layers.map(function (l) { return h("div", { class: "disc" }, h("i", null, String(l.n)), h("span", null, l.name)); }), beam = h("div", { class: "beam" }), grid = h("div", { class: "discs" }, discs, beam);
    var vals = h("div", { class: "list", style: "margin-top:20px" }, a.layers.map(function (l) { return h("div", { class: "row", "data-n": l.n }, h("div", { class: "grow" }, h("div", { class: "ttl" }, l.name), h("div", { class: "sub" }, l.value)), h("span", { class: l.pass === true ? "g" : l.pass === false ? "r" : "t3", style: "font:600 18px var(--sf)" }, l.pass === true ? "✓" : l.pass === false ? "✕" : "–")); }));
    var s = a.social || {}, soc = s.pts != null ? s.line + (s.u15 != null ? " · " + s.u15 + " accounts in 15m" : "") + (s.smart != null ? " · " + s.smart + " top traders hold" : "") : (s.line || "Social: off");
    var sc = a.score && a.score.score;
    el.replaceChildren(backBtn(), h("div", { style: "display:flex;align-items:center;gap:12px;margin-top:2px" }, h("div", { class: "grow" }, h("div", { style: "font:700 24px var(--sf)" }, "Audit · " + (a.symbol || short(mint))), h("div", { class: "sub" }, a.shield + " layers green" + (a.score && a.score.reason ? " · " + a.score.reason : ""))), sc != null ? ring(sc) : null),
      grid, vals, h("div", { class: "list", style: "margin-top:12px" }, h("div", { class: "row" }, h("div", { class: "grow" }, soc))), h("div", { class: "btns" }, h("button", { class: "btn", onclick: function () { location.hash = "#/coin/" + mint; } }, "Open coin"), a.link ? h("a", { class: "btn", href: a.link, target: "_blank", rel: "noopener", style: "color:var(--t1)" }, "Open on FOMO") : null));
    // the cyan beam reads each disc in turn; the verdict appears as it passes
    var rows = vals.children, per = 260;
    a.layers.forEach(function (l, i) { var d = discs[i], res = function () { d.className = "disc " + (l.pass === true ? "ok" : l.pass === false ? "bad" : ""); d.firstChild.textContent = l.pass === true ? "✓" : l.pass === false ? "✕" : "–"; };
      if (RM.matches) { res(); return; } rows[i].style.opacity = 0.25; setTimeout(function () { if (id !== dt.id) return; d.className = "disc read"; var gb = grid.getBoundingClientRect(), db = d.firstChild.getBoundingClientRect();
        beam.style.opacity = 1; beam.style.left = (d.getBoundingClientRect().left - gb.left - 4) + "px"; beam.style.right = "auto"; beam.style.width = (d.getBoundingClientRect().width + 8) + "px"; beam.animate([{ top: (db.top - gb.top) + "px" }, { top: (db.bottom - gb.top - 2) + "px" }], { duration: per - 20, easing: "linear", fill: "forwards" });
        setTimeout(function () { if (id !== dt.id) return; res(); rows[i].style.transition = "opacity .25s"; rows[i].style.opacity = 1; if (i === a.layers.length - 1) beam.style.opacity = 0; }, per - 20); }, i * per); });
  }

  /* ================================================================ SEARCH + BELL */
  var B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  function openSearch() {
    var box = $("#search"), res = h("div", { class: "list", style: "margin-top:14px" }), ip = h("input", { type: "search", placeholder: "Name, symbol or mint", autocapitalize: "off", autocorrect: "off", spellcheck: "false", "aria-label": "Search" });
    function known() {
      var m = {}; ((STATE && STATE.positions) || []).forEach(function (p) { m[p.mint] = p.symbol; });
      (STATE && STATE.bots || []).forEach(function (b) { (b.feed || []).forEach(function (f) { m[f.mint] = m[f.mint] || f.symbol; }); if (b.last) m[b.last.mint] = m[b.last.mint] || b.last.symbol; });
      act.rows.forEach(function (r) { if (r.mint) m[r.mint] = m[r.mint] || r.symbol; });
      return Object.keys(m).map(function (k) { return { mint: k, symbol: m[k] }; });
    }
    function run() {
      var q = ip.value.trim(), items;
      if (B58.test(q)) items = [{ mint: q, symbol: null, typed: true }];
      else { var ql = q.toLowerCase(); items = q ? known().filter(function (x) { return (x.symbol || "").toLowerCase().indexOf(ql) >= 0 || x.mint.toLowerCase().indexOf(ql) >= 0; }) : []; }
      res.replaceChildren.apply(res, items.length ? items.map(function (x) { return h("button", { class: "row", onclick: function () { closeSearch(); location.hash = "#/coin/" + x.mint; } }, h("div", { class: "grow" }, h("div", { class: "ttl" }, x.symbol || short(x.mint)), h("div", { class: "sub" }, x.typed ? "Open this mint" : short(x.mint))), h("span", { class: "t3" }, "›")); }) : [h("div", { class: "empty", style: "padding:28px 16px" }, q ? "Nothing found in tonight's coins" : "Type a name, symbol or mint")]);
    }
    ip.addEventListener("input", run); box.replaceChildren(h("div", { class: "sbar" }, ip, h("button", { class: "btn", onclick: closeSearch }, "Cancel")), res); box.hidden = false; run(); ip.focus();
  }
  function closeSearch() { $("#search").hidden = true; }
  async function bellCheck() {
    try { var a = await Data.activity(), top = a.rows.length ? a.rows[0].id : 0; $("#bell-dot").hidden = !(top > Number(LS.get("seen") || 0)); bellCheck.top = top; } catch (e) {}
  }

  /* ================================================================ ROUTER */
  /* ---------- one-time pairing: iOS home-screen apps start with empty storage, so the key is copied in Safari and pasted here. Client-side only; the key is never put in a URL, a log or an error. */
  function cleanKey(v) { v = String(v || "").trim(); var m = v.match(/[#&]k=([A-Za-z0-9_-]+)/); if (m) v = m[1]; return /^[A-Za-z0-9_-]{40,50}$/.test(v) ? v : ""; }
  async function tryKey(k) {   /* resolves true / false (wrong key) / null (cannot reach the desk) */
    var f; try { var r = await fetch("state.enc.json?t=" + Date.now(), { cache: "no-store" }); if (!r.ok) return null; f = await r.json(); } catch (e) { return null; }
    try { var ck = await crypto.subtle.importKey("raw", u8(k), "AES-GCM", false, ["decrypt"]); await crypto.subtle.decrypt({ name: "AES-GCM", iv: u8(f.iv), additionalData: new TextEncoder().encode("state") }, ck, u8(f.ct)); return true; } catch (e) { return false; }
  }
  var pairEl = null;
  function syncPair(tab) {
    if (IS_SA || !key) { if (pairEl) pairEl.hidden = true; return; }
    if (!pairEl) {
      var btn = h("button", { class: "btn", onclick: async function () {
        var ok = false; try { await navigator.clipboard.writeText(key); ok = true; } catch (e) {}
        if (!ok) try { var ta = h("textarea", { style: "position:fixed;opacity:0" }); ta.value = key; document.body.append(ta); ta.select(); ok = document.execCommand("copy"); ta.remove(); } catch (e) {}
        if (ok) { btn.textContent = "Kopiert"; setTimeout(function () { btn.textContent = "Schlüssel kopieren"; }, 2500); } else toast("Kopieren nicht möglich");
      } }, "Schlüssel kopieren");
      pairEl = h("div", { class: "card pairc", id: "paircopy" }, h("div", { class: "grow" }, "Für das Home-Bildschirm-Symbol:"), btn);
      $("#views").parentNode.insertBefore(pairEl, $("#views"));
    }
    pairEl.hidden = !(tab === "home" || tab === "account");
  }
  function pairing() {
    var inp = h("input", { class: "txt", type: "password", autocomplete: "off", autocapitalize: "off", spellcheck: "false", id: "pairkey", "aria-label": "Schlüssel" }), msg = h("div", { class: "t2", id: "pairmsg", style: "min-height:22px;margin-top:10px", role: "status" }, "");
    var save = h("button", { class: "btn blue", onclick: async function () {
      var k = cleanKey(inp.value); if (!k) { msg.textContent = "Schlüssel passt nicht"; msg.className = "r"; return; }
      save.disabled = true; msg.className = "t2"; msg.textContent = "Prüfe …"; var ok = await tryKey(k); save.disabled = false;
      if (ok === null) { msg.className = "r"; msg.textContent = "Desk nicht erreichbar · später nochmal"; return; }
      if (!ok) { msg.className = "r"; msg.textContent = "Schlüssel passt nicht"; return; }
      LS.set("k", k); inp.value = ""; try { await navigator.clipboard.writeText(""); } catch (e) {} location.reload();
    } }, "Speichern");
    var paste = h("button", { class: "btn", onclick: async function () {
      try { var t = await navigator.clipboard.readText(); if (t) { inp.value = t.trim(); msg.className = "t2"; msg.textContent = ""; } else { msg.className = "r"; msg.textContent = "Zwischenablage ist leer"; } } catch (e) { msg.className = "r"; msg.textContent = "Einfügen nicht erlaubt · Feld lange drücken und einfügen"; }
    } }, "Einfügen");
    return h("div", { class: "card pairf" }, h("div", { class: "h1s" }, "Schlüssel einfügen"), h("div", { class: "t2", style: "margin:6px 0 14px" }, "Einmal in Safari den Schlüssel kopieren, hier einfügen."), inp, h("div", { class: "btns" }, paste, save), msg);
  }
  var TABS = ["home", "bots", "activity", "account"], TITLES = { home: "Grok Bot ›", bots: "Bots", activity: "Activity", account: "Account" };
  function route() {
    syncPair((hashPath().replace(/^#\/?/, "").split("/")[0]) || "home");
    var p = hashPath().replace(/^#\/?/, "").split("/"), t = p[0] || "home", views = ["home", "bots", "activity", "account", "detail"];
    if (t === "coin" || t === "audit") { show("detail", "home"); (t === "coin" ? showCoin : showAudit)(decodeURIComponent(p[1] || "")); return; }
    if (TABS.indexOf(t) < 0) t = "home";
    show(t, t); dt.id++;
    if (t === "home") { STATE ? updateHome(STATE) : homeSkeleton(); }
    if (t === "bots") STATE && updateBots(STATE);
    if (t === "activity") { updateActivity(); LS.set("seen", String(bellCheck.top || 0)); $("#bell-dot").hidden = true; }
    if (t === "account") updateAccount(p[1]);
    function show(v, tab) { views.forEach(function (x) { $("#v-" + x).hidden = x !== v; }); document.querySelectorAll("#tabs button").forEach(function (b) { b.classList.toggle("on", b.dataset.tab === tab); });  window.scrollTo(0, 0); }
  }
  function onState(st) {
    var t = hashPath().replace(/^#\/?/, "").split("/")[0] || "home";
    $("#paper-pill").hidden = !st.paper;                                                          // STEP 13: every screen says PAPER (the pill sits in the top bar, which is on every screen)
    $("#avatar-i").textContent = ((accV.acc && accV.acc.fomo_handle) || "G").replace(/^@/, "")[0].toUpperCase();
    if (t === "home") updateHome(st); if (t === "bots") updateBots(st); else if (!home.built) updateHomeQuiet(st);
    bellCheck();
  }
  function updateHomeQuiet(st) { /* first state arrived while another tab is open: build home in the background */ if (!home.built) { try { updateHome(st); } catch (e) {} } }
  document.querySelectorAll("#tabs button").forEach(function (b) { b.addEventListener("click", function () { location.hash = "#/" + b.dataset.tab; }); });
  $("#avatar").addEventListener("click", function () { location.hash = "#/account"; });
  $("#title").addEventListener("click", function () { location.hash = "#/bots"; });
  $("#search-btn").addEventListener("click", openSearch);
  $("#bell").addEventListener("click", function () { location.hash = "#/activity"; });
  window.addEventListener("hashchange", function () { if (!MODE) return; keepKey(); route(); });

  if (!MODE) {
    $("#views").replaceChildren(pairing());
  } else {
    if (!location.hash || location.hash === "#") history.replaceState(null, "", location.pathname + location.search + "#/home");
    keepKey(); route(); if (!STATE) { if (lastGood && (location.hash.indexOf("#/home") === 0)) { /* the first pull replaces it */ } homeSkeleton(); }
    pull();
    if (MODE === "A" && tok) try { var es = new EventSource("/api/stream?t=" + encodeURIComponent(tok)); ["balance", "fill", "order", "exit"].forEach(function (n) { es.addEventListener(n, function () { clearTimeout(pull.t); pull.t = setTimeout(pull, 150); }); }); } catch (e) {}
    if ("serviceWorker" in navigator && location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1") { if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(function () {}); }
  }
})();
