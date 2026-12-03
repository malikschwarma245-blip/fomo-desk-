/* chart.js - hand-made canvas charts (devicePixelRatio aware). Line (balance + marks) and Candles (1-minute). No library. */
(function () {
  "use strict";
  var RM = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)");
  var C = { green: "#00d35a", red: "#ff453a", blue: "#0a84ff", orange: "#ff9f0a", t2: "rgba(235,235,245,0.6)", t3: "rgba(235,235,245,0.3)", sep: "rgba(84,84,88,0.55)" };
  var FONT = '600 11px -apple-system, "SF Pro Text", system-ui, sans-serif';
  function fit(cv) {
    var r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1, w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    var g = cv.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); return { g: g, w: w, h: h };
  }
  function ease(t) { return 1 - Math.pow(1 - t, 3); }
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function money(n) { return (n < 0 ? "-" : "") + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  /* ---------------- balance line: points [{t,v}], start, marks [{t,kind,label}] */
  function Line(cv) { this.cv = cv; this.d = { points: [], marks: [], start: null }; this.anim = null; var me = this; if (window.ResizeObserver) new ResizeObserver(function () { me.draw(); }).observe(cv); }
  Line.prototype.setData = function (d) {
    var o = this.d.points, n = d.points || [], me = this;
    // a new point slides in over 250 ms (the last point glides from the old last point to its new place)
    if (!(RM && RM.matches) && o.length && n.length === o.length + 1 && n[n.length - 2].t === o[o.length - 1].t) {
      this.anim = { from: o[o.length - 1], t0: performance.now() };
      (function step() { me.draw(); if (me.anim && performance.now() - me.anim.t0 < 250) requestAnimationFrame(step); else { me.anim = null; me.draw(); } })();
    }
    this.d = { points: n, marks: d.marks || [], start: d.start };
    if (!this.anim) this.draw();
  };
  Line.prototype.draw = function () {
    var f = fit(this.cv), g = f.g, W = f.w, H = f.h, P = this.d.points.slice(), M = this.d.marks, start = this.d.start;
    g.clearRect(0, 0, W, H);
    if (!P.length) return;
    var padL = 16, padR = 16, top = 112, bot = 22;
    if (this.anim && P.length > 1) {                                           // slide the newest point in
      var k = ease(Math.min(1, (performance.now() - this.anim.t0) / 250)), L = P[P.length - 1], F = this.anim.from;
      P[P.length - 1] = { t: F.t + (L.t - F.t) * k, v: F.v + (L.v - F.v) * k };
    }
    var t0 = P[0].t, t1 = P[P.length - 1].t; if (t1 === t0) t1 = t0 + 60;
    var vs = P.map(function (p) { return p.v; });
    var lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs); if (hi === lo) { hi += 0.5; lo -= 0.5; }
    var pad = (hi - lo) * 0.12; lo -= pad; hi += pad;                           // scaled to the data; the start line is pinned to the edge when it is out of range
    var X = function (t) { return padL + (t - t0) / (t1 - t0) * (W - padL - padR); }, Y = function (v) { return top + (1 - (v - lo) / (hi - lo)) * (H - top - bot); };
    if (start != null) {                                                        // dashed start line (pinned to the bottom/top edge when the balance is far from it)
      var ys = Math.min(H - bot, Math.max(top, Y(start))), below = Y(start) > H - bot;
      g.save(); g.setLineDash([4, 5]); g.strokeStyle = C.t3; g.lineWidth = 1; g.beginPath(); g.moveTo(0, ys); g.lineTo(W, ys); g.stroke(); g.restore();
      g.fillStyle = C.t3; g.font = FONT; g.textAlign = "right"; g.fillText("Start " + money(start) + (Y(start) > H - bot ? " ↓" : Y(start) < top ? " ↑" : ""), W - padR, ys - 6);
    }
    if (P.length === 1) { g.fillStyle = C.green; g.beginPath(); g.arc(X(P[0].t), Y(P[0].v), 4, 0, 7); g.fill(); return; }
    var grad = g.createLinearGradient(0, top, 0, H - bot); grad.addColorStop(0, "rgba(0,211,90,0.28)"); grad.addColorStop(1, "rgba(0,211,90,0)");
    g.beginPath(); P.forEach(function (p, i) { i ? g.lineTo(X(p.t), Y(p.v)) : g.moveTo(X(p.t), Y(p.v)); });
    g.lineTo(X(P[P.length - 1].t), H - bot); g.lineTo(X(P[0].t), H - bot); g.closePath(); g.fillStyle = grad; g.fill();
    g.beginPath(); P.forEach(function (p, i) { i ? g.lineTo(X(p.t), Y(p.v)) : g.moveTo(X(p.t), Y(p.v)); });
    g.strokeStyle = C.green; g.lineWidth = 2.2; g.lineJoin = "round"; g.lineCap = "round"; g.stroke();
    var e = P[P.length - 1]; g.fillStyle = C.green; g.beginPath(); g.arc(X(e.t), Y(e.v), 4.5, 0, 7); g.fill();
    // marks above the line; a later mark that would overlap moves up a row, never overlaps
    function vAt(t) { for (var i = 1; i < P.length; i++) if (P[i].t >= t) { var a = P[i - 1], b = P[i], k = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t); return a.v + (b.v - a.v) * k; } return P[P.length - 1].v; }
    g.font = FONT; var placed = [], col = { bought: C.blue, sold: C.green, stopped: C.red };
    M.filter(function (m) { return m.t >= t0 && m.t <= t1 + 1; }).sort(function (a, b) { return a.t - b.t; }).forEach(function (m) {
      var txt = m.label || "", w = g.measureText(txt).width + 16, x = Math.min(Math.max(X(m.t) - w / 2, 4), W - w - 4), py = Y(vAt(m.t)), y = null;
      for (var r = 0; r < 6; r++) {                                             // a later mark that would overlap an earlier one moves up a row; real rectangles, never overlapping
        var yy = py - 34 - r * 24; if (yy < 2) break;
        var hit = placed.some(function (q) { return x < q.x + q.w + 4 && x + w + 4 > q.x && yy < q.y + 24 && yy + 24 > q.y; });
        if (!hit) { y = yy; break; }
      }
      if (y == null) return;                                                    // out of room: skipped rather than drawn on top of another
      placed.push({ x: x, y: y, w: w });
      g.strokeStyle = C.sep; g.lineWidth = 1; g.beginPath(); g.moveTo(X(m.t), y + 20); g.lineTo(X(m.t), py - 5); g.stroke();
      g.fillStyle = col[m.kind] || C.blue; rr(g, x, y, w, 20, 10); g.fill();
      g.fillStyle = m.kind === "sold" ? "#000" : "#fff"; g.textAlign = "center"; g.fillText(txt, x + w / 2, y + 14);
    });
  };

  /* ---------------- 1-minute candles: [{t,o,h,l,c}], exit (price) */
  function Candles(cv) { this.cv = cv; this.d = { candles: [], exit: null }; var me = this; if (window.ResizeObserver) new ResizeObserver(function () { me.draw(); }).observe(cv); }
  Candles.prototype.setData = function (d) { this.d = d; this.draw(); };
  Candles.prototype.draw = function () {
    var f = fit(this.cv), g = f.g, W = f.w, H = f.h, cs = this.d.candles || [], ex = this.d.exit; g.clearRect(0, 0, W, H);
    if (!cs.length) return;
    var padL = 16, padR = 52, top = 12, bot = 18, lo = Math.min.apply(null, cs.map(function (c) { return c.l; })), hi = Math.max.apply(null, cs.map(function (c) { return c.h; }));
    if (ex != null) { lo = Math.min(lo, ex); hi = Math.max(hi, ex); } if (hi === lo) { hi *= 1.01; lo *= 0.99; }
    var pd = (hi - lo) * 0.08; lo -= pd; hi += pd;
    var Y = function (v) { return top + (1 - (v - lo) / (hi - lo)) * (H - top - bot); }, n = cs.length, step = (W - padL - padR) / Math.max(n, 1), bw = Math.max(2, Math.min(9, step * 0.62));
    g.strokeStyle = C.sep; g.lineWidth = 0.5; for (var i = 0; i < 4; i++) { var y = top + i * (H - top - bot) / 3; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    cs.forEach(function (c, i) {
      var x = padL + step * (i + 0.5), up = c.c >= c.o, col = up ? C.green : C.red;
      g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 1.3; g.beginPath(); g.moveTo(x, Y(c.h)); g.lineTo(x, Y(c.l)); g.stroke();
      var y1 = Y(Math.max(c.o, c.c)), y2 = Y(Math.min(c.o, c.c)); g.fillRect(x - bw / 2, y1, bw, Math.max(1.5, y2 - y1));
    });
    if (ex != null) {
      g.save(); g.setLineDash([6, 5]); g.strokeStyle = C.orange; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, Y(ex)); g.lineTo(W, Y(ex)); g.stroke(); g.restore();
      g.fillStyle = C.orange; g.font = FONT; g.textAlign = "right"; g.fillText("Exit", W - 8, Y(ex) - 6);
    }
  };
  window.Charts = { Line: Line, Candles: Candles };
})();
