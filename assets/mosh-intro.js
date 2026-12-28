// yuusef.com/mosh — the way in. A dead channel finds the tape: static, tracking, the title. Then the title screen itself
// gets datamoshed: its blocks drag, smear and drop out in patches until the booth is showing underneath.
// Full length the first time in a visit, just the melt after that. Tap or press any key to skip to the melt.
(function intro() {
  "use strict";
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let again = false;
  try { again = !!sessionStorage.getItem("yu_mosh_in"); sessionStorage.setItem("yu_mosh_in", "1"); } catch (e) { /* storage blocked: play it in full */ }

  const cv = document.createElement("canvas"), g = cv.getContext("2d");
  if (!g) return;
  cv.className = "mosh-in"; cv.setAttribute("aria-hidden", "true");
  document.body.prepend(cv);
  const K = Math.min(1.5, window.devicePixelRatio || 1), W = cv.width = Math.ceil(innerWidth * K), H = cv.height = Math.ceil(innerHeight * K);
  const B = Math.max(14, Math.round(18 * K)), COLS = Math.ceil(W / B), ROWS = Math.ceil(H / B);
  const back = document.createElement("canvas"); back.width = W; back.height = H; const bg = back.getContext("2d");
  const snow = document.createElement("canvas"); snow.width = 96; snow.height = 160;
  const sg = snow.getContext("2d"), px = sg.createImageData(96, 160);
  const HOLD = again ? 420 : 2300, MELT = 1900;
  const rnd = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
  const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  let t0 = 0, meltAt = 0, last = 0, over = false;

  function noise(a) {
    for (let i = 0; i < px.data.length; i += 4) { const v = Math.random() * 255; px.data[i] = v; px.data[i + 1] = v * 0.42; px.data[i + 2] = v * 0.45; px.data[i + 3] = 255; }
    sg.putImageData(px, 0, 0); g.globalAlpha = a; g.imageSmoothingEnabled = false; g.drawImage(snow, 0, 0, W, H); g.globalAlpha = 1;
  }
  const title = (x, y, c) => { g.fillStyle = c; g.fillText("mosh booth", x, y); };

  function screen(t) {      // the title card, t = 0 to 1
    const lock = again ? 1 : ease((t - 0.16) / 0.34), off = 1 - lock;      // how far the tracking has settled
    g.fillStyle = "#080607"; g.fillRect(0, 0, W, H);
    const glow = g.createRadialGradient(W / 2, H * 0.46, 0, W / 2, H * 0.46, Math.max(W, H) * 0.55);
    glow.addColorStop(0, "rgba(150,18,38," + 0.75 * lock + ")"); glow.addColorStop(1, "rgba(60,4,14," + 0.35 * lock + ")");
    g.fillStyle = glow; g.fillRect(0, 0, W, H);
    noise(0.12 + 0.3 * off);
    const size = Math.min(W * 0.165, 104 * K);
    g.textAlign = "center"; g.textBaseline = "middle"; g.font = size + "px UnifrakturMaguntia, serif";
    g.globalAlpha = lock; g.shadowColor = "#b8172f"; g.shadowBlur = 26 * K;
    title(W / 2, H * 0.46, "#b8172f"); g.shadowBlur = 0;
    title(W / 2 - (2 + 26 * off) * K, H * 0.46, "rgba(255,45,72,.55)"); title(W / 2 + 0.8 * K, H * 0.46, "#ece5d6"); g.globalAlpha = 1;
    g.font = 20 * K + "px VT323, monospace"; g.fillStyle = "#ece5d6";
    if (!again) {
      g.fillText(lock < 0.9 ? "TRACKING" + ".".repeat(1 + Math.floor(t * 14) % 3) : "HOLD ANYTHING LONG ENOUGH AND IT MELTS", W / 2, H * 0.46 + size * 0.95, W * 0.9);
      const w = Math.min(W * 0.5, 240 * K), y = H * 0.46 + size * 1.32;
      g.strokeStyle = "#6e0d1c"; g.lineWidth = K; g.strokeRect(W / 2 - w / 2, y, w, 9 * K);
      g.fillStyle = "#b8172f"; g.fillRect(W / 2 - w / 2 + 2 * K, y + 2 * K, (w - 4 * K) * ease(t / 0.92), 5 * K);
    }
    // tape slip: a few bands pushed sideways, less and less as it locks, and again just before it goes
    const slip = off + ease((t - 0.86) / 0.14) * 0.5;
    if (slip > 0.02) {
      bg.drawImage(cv, 0, 0); const n = Math.floor(performance.now() / 70);
      for (let i = 0; i < 9; i++) {
        const y = Math.floor(rnd(i, n) * H), h = Math.ceil((8 + rnd(i, n + 5) * 46) * K), dx = (rnd(i, n + 9) - 0.5) * W * 0.34 * slip;
        g.drawImage(back, 0, y, W, h, dx, y, W, h);
      }
    }
    g.fillStyle = "rgba(0,0,0,.22)"; for (let y = 0; y < H; y += 3 * K) g.fillRect(0, y, W, K);
  }

  function melt(m) {        // m = 0 to 1. no new picture is drawn: the old one is moved around by its own blocks
    bg.globalCompositeOperation = "copy"; bg.drawImage(cv, 0, 0); bg.globalCompositeOperation = "source-over";
    g.imageSmoothingEnabled = false;
    const gone = ease((m - 0.22) / 0.78) * 1.03, was = ease((m - 0.22 - 0.03) / 0.78) * 1.03;
    for (let y = ROWS - 1; y >= 0; y--) for (let x = 0; x < COLS; x++) {
      const pick = 0.55 * rnd(Math.floor(x / 4) + 3, Math.floor(y / 4)) + 0.45 * rnd(x, y);      // neighbours go roughly together
      if (pick < gone) { g.clearRect(x * B, y * B, B, B); continue; }
      if (pick < was) continue;
      const push = (0.35 + m) * 9 * K, col = rnd(Math.floor(x / 3), 41);
      const dx = Math.round(Math.sin(y * 0.33 + m * 5) * push * (0.3 + rnd(x, y + 11) * 0.7)), dy = Math.round(push * (0.25 + col * 1.5));
      const sx = Math.max(0, Math.min(W - B, x * B - dx)), sy = Math.max(0, y * B - dy);
      g.clearRect(x * B, y * B, B, B); g.drawImage(back, sx, sy, B, B, x * B, y * B, B, B);
    }
  }

  function end() { if (over) return; over = true; cv.remove(); removeEventListener("keydown", skip, true); }
  function skip(e) { if (!meltAt) { if (e && e.type === "keydown") { e.preventDefault(); e.stopPropagation(); } meltAt = performance.now(); cv.style.pointerEvents = "none"; } }
  cv.addEventListener("pointerdown", skip); addEventListener("keydown", skip, true);

  function frame(now) {
    if (over) return;
    if (document.hidden) { end(); return; }
    requestAnimationFrame(frame);
    if (now - last < 30) return; last = now;
    if (!t0) t0 = now;
    if (!meltAt && now - t0 >= HOLD) { meltAt = now; cv.style.pointerEvents = "none"; }
    if (!meltAt) screen((now - t0) / HOLD);
    else { if (now - meltAt >= MELT) end(); else melt((now - meltAt) / MELT); }
  }
  // wait for the two typefaces, but never for long
  const go = () => requestAnimationFrame(frame);
  if (document.hidden) { end(); return; }
  const fonts = document.fonts ? Promise.all([document.fonts.load("60px UnifrakturMaguntia"), document.fonts.load("20px VT323")]) : Promise.resolve();
  Promise.race([fonts, new Promise((r) => setTimeout(r, 700))]).then(go, go);
  setTimeout(end, HOLD + MELT + 2500);      // whatever happens, the booth is never left covered
})();
