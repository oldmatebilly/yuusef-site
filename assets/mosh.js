// yuusef.com/mosh — the mosh booth.
// A real datamosh, done live. tape.bin holds 8 short shots as compressed video (VP8): each shot is one full picture
// followed by frames that only say what moved. Holding feeds the decoder the movement of a different shot and never
// its full picture, so the image on screen gets dragged around by someone else's motion. Letting go shows the clean
// tape again. Browsers without a video decoder get tape-lite.mp4 instead: clean on the left half, melted on the right.
(function mosh() {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const MEDIA = "/mosh/media/";
  const SONG_PAD = 0.2;        // song.m4a carries 0.2 s of real song before the loop starts, so the join is clean
  const BLOOM = 5;             // the first moves after a press or a cut are applied twice: a harder smear
  const MUFFLE = 700, OPEN = 20000;   // low-pass on the song: held / let go
  const calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  const stage = $("m-stage"), view = $("m-view"), card = $("m-card"), startBtn = $("m-start"),
        holdBtn = $("m-hold"), stateEl = $("m-state"), tcEl = $("m-tc"), soundBtn = $("m-sound");

  // ── picture: one greyscale texture, tinted oxblood to bone, with light tape wear ──
  const gl = view.getContext("webgl", { alpha: false, antialias: false, preserveDrawingBuffer: false });
  if (!gl) return fail("THIS BROWSER CAN'T PLAY THE TAPE");
  const FS = `precision highp float;
    varying vec2 v; uniform sampler2D t; uniform float time, held, calm; uniform vec2 part;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float s(vec2 p){ p = clamp(p, vec2(.004), vec2(.996)); return texture2D(t, vec2(part.x + p.x * part.y, p.y)).r; }
    vec3 tint(float l){
      vec3 a = vec3(.030,.020,.026), b = vec3(.58,.07,.12), c = vec3(.88,.36,.35), d = vec3(.93,.88,.82);
      return l < .4 ? mix(a, b, l / .4) : l < .8 ? mix(b, c, (l - .4) / .4) : mix(c, d, (l - .8) / .2);
    }
    void main(){
      float row = floor(v.y * 424.), tk = floor(time * 30.);
      vec2 p = v;
      float w = (h(vec2(row, tk)) - .5) * .0016 * (1. + held);
      float head = smoothstep(.978, 1., v.y);
      p.x += (w + head * (.02 + .03 * h(vec2(floor(row / 3.), tk)))) * (1. - calm);
      float l = s(p);
      float soft = (s(p - vec2(.006, 0.)) + s(p - vec2(.013, 0.)) + s(p + vec2(.004, 0.))) / 3.;
      vec3 col = tint(l) * .72 + tint(soft) * .28;
      col *= .90 + .10 * sin(v.y * 424. * 6.2832);
      col += (h(floor(v * vec2(480., 848.)) + tk * 1.7 * (1. - calm)) - .5) * .085;
      gl_FragColor = vec4(col, 1.);
    }`;
  const VS = "attribute vec2 a; varying vec2 v; void main(){ v = vec2(a.x * .5 + .5, .5 - a.y * .5); gl_Position = vec4(a, 0., 1.); }";
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return fail("THIS BROWSER CAN'T PLAY THE TAPE");
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, "a"); gl.linkProgram(prog); gl.useProgram(prog);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const U = {}; for (const n of ["time", "held", "calm", "part"]) U[n] = gl.getUniformLocation(prog, n);
  const texture = () => {
    const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([12, 5, 7, 255]));
    return x;
  };
  const texClean = texture(), texMelt = texture();
  let spare = null;
  function upload(tex, src) {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (!spare) {
      while (gl.getError()) { /* clear old errors */ }
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); if (!gl.getError()) return; } catch (e) { /* go through a canvas */ }
      spare = document.createElement("canvas");
    }
    spare.width = src.displayWidth || src.videoWidth; spare.height = src.displayHeight || src.videoHeight;
    spare.getContext("2d").drawImage(src, 0, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, spare);
  }
  function paint(tex, x, w, now) {
    gl.viewport(0, 0, view.width, view.height);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1f(U.time, (now / 1000) % 100); gl.uniform1f(U.held, held ? 1 : 0); gl.uniform1f(U.calm, calm ? 1 : 0);
    gl.uniform2f(U.part, x, w);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // ── state ──
  let tape = null, lookup = [], held = false, live = false, player = null;
  let ac = null, src = null, lp = null, gain = null, songBuf = null, t0 = 0, muted = false, startedAt = performance.now();
  const pos = () => {      // seconds since the tape started; the song is the clock once it plays
    if (live && src) return Math.max(0, ac.currentTime - t0 - (ac.outputLatency || ac.baseLatency || 0));
    return (performance.now() - startedAt) / 1000;
  };

  // ── the live mosh ──
  function LivePlayer(bytes) {
    const shots = []; let o = 0;
    for (const s of tape.shots) shots.push(s.sizes.map((n) => { const f = bytes.subarray(o, o + n); o += n; return f; }));
    let cfg = null, clean = null, melt = null, dead = false, stamp = 0;
    let at = -1;             // last tape frame decoded (keeps counting across loops)
    let synced = false;      // is the melt decoder showing the same picture as the clean one?
    let dk = 0, dj = 1;      // whose movement is being applied, and how far in
    let meltFrom = Infinity, meltShown = -1, late = 0;

    const make = (onFrame) => {
      const d = new VideoDecoder({
        output: (f) => { try { if (!dead) onFrame(f); } finally { f.close(); } },
        error: () => { if (!dead) { dead = true; useLite(); } },
      });
      d.configure(cfg); return d;
    };
    const feed = (d, k, j, ts) => d.decode(new EncodedVideoChunk({ type: j ? "delta" : "key", timestamp: ts, data: shots[k][j] }));
    const run = (d, k, to) => { for (let j = 0; j <= to; j++) feed(d, k, j, ++stamp); };   // rebuild a shot from its full picture

    this.init = async () => {
      for (const hw of ["prefer-software", "no-preference"]) {
        const c = { codec: "vp8", codedWidth: tape.w, codedHeight: tape.h, hardwareAcceleration: hw, optimizeForLatency: true };
        if ((await VideoDecoder.isConfigSupported(c)).supported) { cfg = c; break; }
      }
      if (!cfg) throw new Error("no vp8");
      clean = make((f) => upload(texClean, f));
      melt = make((f) => { if (f.timestamp >= meltFrom) { upload(texMelt, f); meltShown = f.timestamp; } });
    };
    this.press = () => {
      if (at < 0) return;
      const [k, j] = lookup[at % tape.frames];
      if (!synced) { run(melt, k, j); synced = true; }
      dk = (k + 1) % shots.length; dj = 1; meltFrom = stamp + 1; meltShown = -1;
      push();                 // melt on the press itself, not on the next frame
    };
    this.release = () => { synced = false; meltFrom = Infinity; };
    function push() {
      if (dj >= shots[dk].length) { dk = (dk + 1) % shots.length; dj = 1; }
      feed(melt, dk, dj, ++stamp);
      if (dj <= BLOOM) feed(melt, dk, dj, ++stamp);
      dj++;
    }
    this.step = (want) => {
      if (dead) return;
      if (at < 0 || want - at > 20 || want < at) {     // first frame, or the page was asleep: jump there
        const [k, j] = lookup[want % tape.frames];
        run(clean, k, j); at = want;
        if (!held) synced = false;
        return;
      }
      // a device that can't keep up gets the ready-made version
      late = clean.decodeQueueSize + melt.decodeQueueSize > 45 ? late + 1 : 0;
      if (late > 90) { dead = true; useLite(); return; }
      while (at < want) {
        at++;
        const [k, j] = lookup[at % tape.frames];
        feed(clean, k, j, ++stamp);
        if (held) {
          if (j === 0) { dk = (k + 1) % shots.length; dj = 1; }    // new smear lands on the beat
          push();
        } else if (j === 0 || synced) { feed(melt, k, j, ++stamp); synced = true; }
      }
    };
    this.draw = (now) => paint(held && meltShown >= 0 ? texMelt : texClean, 0, 1, now);
    this.close = () => { dead = true; for (const d of [clean, melt]) try { if (d && d.state !== "closed") d.close(); } catch (e) { /* already closed */ } };
  }

  // ── the ready-made version: one video, clean half and melted half ──
  function LitePlayer() {
    const vid = document.createElement("video");
    vid.muted = vid.loop = vid.playsInline = true; vid.setAttribute("muted", ""); vid.setAttribute("playsinline", "");
    vid.preload = "auto"; vid.src = MEDIA + "tape-lite.mp4";
    let nudged = 0;
    this.init = () => new Promise((ok, no) => {
      vid.addEventListener("loadeddata", ok, { once: true }); vid.addEventListener("error", no, { once: true });
      vid.load(); vid.play().catch(() => {});
    });
    this.press = this.release = () => {};
    this.step = () => {
      if (vid.paused && !calmIdle()) vid.play().catch(() => {});
      const p = pos() % tape.loop, now = performance.now();
      let d = Math.abs(vid.currentTime - p); d = Math.min(d, tape.loop - d);
      if (d > 0.12 && !vid.seeking && now - nudged > 1500) { vid.currentTime = p; nudged = now; }
    };
    this.draw = (now) => { if (vid.readyState >= 2) upload(texClean, vid); paint(texClean, held ? 0.5 : 0, 0.5, now); };
    this.close = () => vid.pause();
  }
  const calmIdle = () => calm && !live;

  async function useLite() {
    if (player) player.close();
    const p = new LitePlayer();
    try { await p.init(); player = p; document.documentElement.dataset.mosh = "lite"; }
    catch (e) { fail("THE TAPE WON'T LOAD. TRY REFRESHING."); throw e; }
  }

  // ── the hold ──
  function press() {
    if (held || !player) return;
    held = true; player.press();
    if (live) {
      stage.classList.add("held"); holdBtn.classList.add("on");
      stateEl.textContent = "TRACKING LOST"; holdBtn.textContent = "LET GO TO SNAP BACK";
      if (lp) lp.frequency.setTargetAtTime(MUFFLE, ac.currentTime, 0.05);
    }
  }
  function release() {
    if (!held) return;
    held = false; player.release();
    stage.classList.remove("held"); holdBtn.classList.remove("on");
    stateEl.textContent = "PLAY \u25B6"; holdBtn.textContent = "HOLD TO MELT";
    if (lp) lp.frequency.setTargetAtTime(OPEN, ac.currentTime, 0.02);
  }
  for (const el of [stage, holdBtn]) {
    el.addEventListener("pointerdown", (e) => {
      if (!live || e.button) return;
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
      press();
    });
    for (const n of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(n, () => { if (live) release(); });
    el.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  const isKey = (e) => e.code === "Space" || (e.code === "Enter" && document.activeElement === holdBtn);
  const elsewhere = (e) => e.target.closest && e.target.closest("a, button") && e.target !== holdBtn;
  addEventListener("keydown", (e) => { if (live && isKey(e) && !elsewhere(e)) { e.preventDefault(); press(); } });
  addEventListener("keyup", (e) => { if (live && isKey(e)) { if (!elsewhere(e)) e.preventDefault(); release(); } });
  addEventListener("blur", () => { if (live) release(); });
  document.addEventListener("visibilitychange", () => {
    if (live) release();
    if (ac) document.hidden ? ac.suspend() : ac.resume();
  });

  // ── start: the tap that unlocks the sound ──
  startBtn.addEventListener("click", async () => {
    if (live || !player) return;
    startBtn.disabled = true;
    try {
      if (navigator.audioSession) navigator.audioSession.type = "playback";   // iPhone: play even with the side switch on silent
      ac = new (window.AudioContext || window.webkitAudioContext)();
      ac.resume();
      if (!songBuf) songBuf = await song;
      const buf = await new Promise((ok, no) => ac.decodeAudioData(songBuf.slice(0), ok, no));
      if (ac.state !== "running") await Promise.race([ac.resume(), new Promise((r) => setTimeout(r, 800))]);
      if (ac.state !== "running") throw new Error("sound blocked");
      lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = OPEN; lp.Q.value = 0.5;
      gain = ac.createGain(); gain.gain.value = 0.8;
      src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      src.loopStart = SONG_PAD; src.loopEnd = SONG_PAD + tape.loop;
      src.connect(lp).connect(gain).connect(ac.destination);
      t0 = ac.currentTime + 0.06; src.start(t0, SONG_PAD);
      soundBtn.hidden = false;
    } catch (e) { src = lp = gain = null; startedAt = performance.now(); }   // no sound? the picture still works
    if (held) release();
    live = true; card.hidden = true; holdBtn.disabled = false; stage.classList.add("live");
    holdBtn.focus({ preventScroll: true });
  });
  soundBtn.addEventListener("click", () => {
    muted = !muted; soundBtn.textContent = muted ? "SOUND OFF" : "SOUND ON"; soundBtn.setAttribute("aria-pressed", muted);
    if (gain) gain.gain.setTargetAtTime(muted ? 0 : 0.8, ac.currentTime, 0.02);
  });

  // ── every screen refresh ──
  function tick(now) {
    requestAnimationFrame(tick);
    if (!player || document.hidden) return;
    const p = calmIdle() ? 2 : pos();
    player.step(Math.floor((p / tape.loop) * tape.frames));
    // before the tap, the tape melts by itself: about 2.6 s melted, 1.7 s clean
    if (!live && !calm) { const m = p % 4.3 > 1.2 && p % 4.3 < 3.8; if (m !== held) m ? press() : release(); }
    player.draw(now);
    const s = Math.floor(p % tape.loop); tcEl.textContent = "0:" + String(s).padStart(2, "0");
  }

  function fail(msg) { startBtn.disabled = true; startBtn.textContent = msg; }
  const get = async (f, as) => { const r = await fetch(MEDIA + f); if (!r.ok) throw new Error(f + " " + r.status); return r[as](); };
  let song = null;
  (async () => {
    try {
      song = get("song.m4a", "arrayBuffer"); song.catch(() => {});
      tape = await get("tape.json", "json");
      tape.shots.forEach((s, k) => s.sizes.forEach((_, j) => { lookup[(s.at + j) % tape.frames] = [k, j]; }));
      const forced = new URLSearchParams(location.search).has("lite");     // yuusef.com/mosh/?lite tests the ready-made version
      if (!forced && window.VideoDecoder && window.EncodedVideoChunk) {
        try {
          const p = new LivePlayer(new Uint8Array(await get("tape.bin", "arrayBuffer")));
          await p.init(); player = p; document.documentElement.dataset.mosh = "live";
        } catch (e) { await useLite(); }
      } else await useLite();
      startedAt = performance.now();
      startBtn.disabled = false; startBtn.textContent = "\u25B6 PLAY TAPE";
      requestAnimationFrame(tick);
    } catch (e) { fail("THE TAPE WON'T LOAD. TRY REFRESHING."); }
  })();
})();
