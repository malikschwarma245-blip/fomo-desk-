// Decrypts <name>.enc.json (AES-256-GCM) with the key from the URL fragment #k=<base64url>. The fragment never goes to the server.
(function () {
  const u8 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), c => c.charCodeAt(0));
  const q = id => document.getElementById(id);
  function key() {
    const m = location.hash.match(/[#&]k=([A-Za-z0-9_-]+)/);
    if (m) { try { localStorage.setItem("k", m[1]); } catch (e) {} history.replaceState(null, "", location.pathname); return m[1]; }
    try { return localStorage.getItem("k"); } catch (e) { return null; }
  }
  async function load(name, k) {
    const r = await fetch(name + ".enc.json?t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const f = await r.json();
    const ck = await crypto.subtle.importKey("raw", u8(k), "AES-GCM", false, ["decrypt"]);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: u8(f.iv), additionalData: new TextEncoder().encode(name) }, ck, u8(f.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  }
  window.deskLoad = load;
  async function tick() {
    const k = key();
    if (!k) { q("s").textContent = "No key"; q("m").textContent = "Open the link with #k=…"; return; }
    try {
      const d = await load("data", k);
      q("s").textContent = d.status || "OK";
      q("m").textContent = "Updated " + (d.ts ? new Date(d.ts * 1000).toLocaleTimeString() : "?") + " · fetched " + new Date().toLocaleTimeString();
      q("j").textContent = JSON.stringify(d, null, 1);
    } catch (e) { q("s").textContent = "Decrypt failed"; q("m").textContent = String(e.message || e); }
  }
  tick(); setInterval(tick, 15000);
})();
