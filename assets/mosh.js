// yuusef.com/mosh — the mosh booth.
// A real datamosh, done live. tape.bin holds 16 short shots, yuusef's own and public-domain horror
// films (Nosferatu, Caligari, Carnival of Souls, Night of the Living Dead), as compressed video (VP8): each shot is one full picture
// followed by frames that only say what moved. Holding feeds the decoder the movement of a different shot and never
// its full picture, so the image on screen gets dragged around by someone else's motion. Letting go leaves the melt
// running for a moment, then heals back to the clean tape in patches. The camera works
// differently, see "the camera". Browsers without a video decoder get tape-lite.mp4 instead: clean on the left half, melted on the right.
(function mosh() {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const MEDIA = "/mosh/media/";
  const SONG_PAD = 0.2;        // song.m4a carries 0.2 s of real song before the loop starts, so the join is clean
  const BLOOM = 5;             // the first moves after a press or a cut are applied twice: a harder smear
  const MUFFLE = 700, OPEN = 20000;   // low-pass on the song: held / let go
  const LINGER = 0.7, HEAL = 1.6;     // seconds after letting go: fully melted, then healing back block by block
  const STRETCH = 4;                  // camera: how many times each of your movements is applied while held
  const TAPE = 0.12;                  // camera: how strongly yuusef's footage shows through, 0 to 1
  const CAM_FX = 0.55;                // camera: how strong the light effects are, next to 1 on the tape
  // one light effect per press, changing at each cut. 0 plain, 1 ghost, 2 drip, 3 edges, 4 one-bit dither
  const FX = [1, 2, 0, 3, 1, 4, 0, 2];
  const calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  const stage = $("m-stage"), view = $("m-view"), card = $("m-card"), startBtn = $("m-start"),
        holdBtn = $("m-hold"), stateEl = $("m-state"), tcEl = $("m-tc"), soundBtn = $("m-sound");

  // ── picture: one greyscale texture, tinted oxblood to bone, with light tape wear ──
  const gl = view.getContext("webgl", { alpha: false, antialias: false, preserveDrawingBuffer: false });
  if (!gl) return fail("THIS BROWSER CAN'T PLAY THE TAPE");
  const FS = `precision highp float;
    varying vec2 v; uniform sampler2D t, t2; uniform float time, wear, calm, heal, fx, amt; uniform vec2 part, part2;
    float melted;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float s(vec2 p){ p = clamp(p, vec2(.004), vec2(.996));
      return mix(texture2D(t, vec2(part.x + p.x * part.y, p.y)).r, texture2D(t2, vec2(part2.x + p.x * part2.y, p.y)).r, melted); }
    vec3 tint(float l){
      vec3 a = vec3(.030,.020,.026), b = vec3(.58,.07,.12), c = vec3(.88,.36,.35), d = vec3(.93,.88,.82);
      return l < .4 ? mix(a, b, l / .4) : l < .8 ? mix(b, c, (l - .4) / .4) : mix(c, d, (l - .8) / .2);
    }
    float bayer2(vec2 a){ a = floor(a); return fract(a.x / 2. + a.y * a.y * .75); }
    float bayer(vec2 a){ return bayer2(a * .25) * .0625 + bayer2(a * .5) * .25 + bayer2(a); }
    void main(){
      // healing: every 16 px block picks its own moment to come back, neighbours roughly together
      vec2 blk = floor(v * vec2(30., 53.));
      melted = step(heal * 1.02, .55 * h(floor(blk / 4.) + 3.) + .45 * h(blk));
      if (heal >= 1.) melted = 0.;
      float a = amt * melted;
      float row = floor(v.y * 424.), tk = floor(time * 30.);
      vec2 p = v;
      float w = (h(vec2(row, tk)) - .5) * .0016 * (1. + wear);
      float head = smoothstep(.978, 1., v.y);
      p.x += (w + head * (.02 + .03 * h(vec2(floor(row / 3.), tk)))) * (1. - calm);
      if (fx > 1.5 && fx < 2.5) {          // drip: some columns get pulled down like wet paint
        float col = floor(v.x * 80.), top = .12 + .7 * h(vec2(floor(col / 5.), 7.)) + .06 * h(vec2(col, 2.));
        float len = a * (.10 + .32 * h(vec2(col, 5.)));
        if (h(vec2(floor(col / 5.), 9.)) > .45 && p.y > top) p.y = p.y < top + len ? top + (p.y - top) * .06 : p.y - len * .94 * exp(-(p.y - top - len) * 9.);
      }
      float l = s(p);
      float soft = (s(p - vec2(.006, 0.)) + s(p - vec2(.013, 0.)) + s(p + vec2(.004, 0.))) / 3.;
      vec3 col = tint(l) * .72 + tint(soft) * .28;
      if (fx > .5 && fx < 1.5) {           // ghost: a red double to one side, a pale one to the other
        float o = .012 + .030 * a, g1 = s(p + vec2(o, 0.)), g2 = s(p - vec2(o, .004));
        col = mix(col, max(col * .82, vec3(g1 * .85, g1 * .05, g1 * .12)), a);
        col += vec3(.93, .80, .74) * smoothstep(.55, 1., g2) * .32 * a;
      } else if (fx > 2.5 && fx < 3.5) {   // edges: the outlines light up, the rest sinks
        vec2 e = vec2(1.6 / 480., 1.6 / 848.);
        float g = length(vec2(s(p + vec2(e.x, 0.)) - s(p - vec2(e.x, 0.)), s(p + vec2(0., e.y)) - s(p - vec2(0., e.y))));
        col = mix(col, col * vec3(.58, .27, .30) + vec3(.93, .74, .68) * smoothstep(.05, .38, g), a * .9);
      } else if (fx > 3.5) {               // dither: one-bit print
        vec2 c = floor(v * vec2(240., 424.));
        float bit = step(bayer(c) * .8 + .1, s((c + .5) / vec2(240., 424.)));
        col = mix(col, mix(vec3(.09, .02, .035), vec3(.90, .62, .56), bit), a * .8);
      }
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
  const U = {}; for (const n of ["time", "wear", "calm", "part", "part2", "heal", "fx", "amt"]) U[n] = gl.getUniformLocation(prog, n);
  gl.uniform1i(gl.getUniformLocation(prog, "t"), 0); gl.uniform1i(gl.getUniformLocation(prog, "t2"), 1);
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
  // clean and melt are [texture, left edge, width]; heal says how much of the melt has gone
  function paint(now, clean, melt) {
    const gone = melt ? heal : 1; melt = melt || clean;
    gl.viewport(0, 0, view.width, view.height);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, melt[0]);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, clean[0]);
    gl.uniform1f(U.time, (now / 1000) % 100); gl.uniform1f(U.wear, 1 - gone); gl.uniform1f(U.calm, calm ? 1 : 0);
    gl.uniform1f(U.heal, gone); gl.uniform1f(U.fx, fx);
    gl.uniform1f(U.amt, (cam ? CAM_FX : 1) * (0.45 + 0.55 * Math.exp(-Math.max(0, now - fxAt) / 700)));      // strongest on the beat, then settles
    gl.uniform2f(U.part, clean[1], clean[2]); gl.uniform2f(U.part2, melt[1], melt[2]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
  }

  // ── state ──
  let tape = null, lookup = [], held = false, live = false, player = null;
  let cam = null, rec = null, reviewing = false;      // camera on, recording, looking at a finished recording
  let melting = false, heal = 1, letGo = 0, lastNow = 0;   // melting covers the hold and the linger after it
  let fx = 0, fxAt = 0, fxN = 0, shotNow = -1;
  const fxTest = new URLSearchParams(location.search).get("fx");      // yuusef.com/mosh/?fx=2 keeps one effect on
  const nextFx = (now) => { fx = fxTest !== null ? +fxTest : FX[fxN++ % FX.length]; fxAt = now; };
  const tapeMelt = () => melting && !cam;
  let ac = null, songOut = null, songIn = null, src = null, lp = null, gain = null, songBuf = null, t0 = 0, muted = false, startedAt = performance.now();
  const pos = () => {      // seconds since the tape started; the song is the clock once it plays
    if (live && src) return Math.max(0, ac.currentTime - t0 - (rec ? 0 : ac.outputLatency || ac.baseLatency || 0));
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

    this.tex = texClean; this.part = 1;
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
      const again = meltShown >= 0 && meltFrom < Infinity;     // pressed again before it healed: keep melting what's there
      if (!again) {
        if (!synced) { run(melt, k, j); synced = true; }
        meltFrom = stamp + 1; meltShown = -1;
      }
      dk = (k + 1) % shots.length; dj = 1;
      push();                 // melt on the press itself, not on the next frame
    };
    this.settle = () => { synced = false; meltFrom = Infinity; meltShown = -1; };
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
        if (!tapeMelt()) synced = false;
        return;
      }
      // a device that can't keep up gets the ready-made version
      late = clean.decodeQueueSize + melt.decodeQueueSize > 45 ? late + 1 : 0;
      if (late > 90) { dead = true; useLite(); return; }
      while (at < want) {
        at++;
        const [k, j] = lookup[at % tape.frames];
        feed(clean, k, j, ++stamp);
        if (tapeMelt()) {
          if (j === 0) { dk = (k + 1) % shots.length; dj = 1; }    // new smear lands on the beat
          push();
        } else if (j === 0 || synced) { feed(melt, k, j, ++stamp); synced = true; }
      }
    };
    this.draw = (now) => paint(now, [texClean, 0, 1], tapeMelt() && meltShown >= 0 ? [texMelt, 0, 1] : null);
    this.close = () => { dead = true; for (const d of [clean, melt]) try { if (d && d.state !== "closed") d.close(); } catch (e) { /* already closed */ } };
  }

  // ── the ready-made version: one video, clean half and melted half ──
  function LitePlayer() {
    const vid = document.createElement("video");
    vid.muted = vid.loop = vid.playsInline = true; vid.setAttribute("muted", ""); vid.setAttribute("playsinline", "");
    vid.preload = "auto"; vid.src = MEDIA + "tape-lite.mp4";
    let nudged = 0;
    this.tex = texClean; this.part = 0.5;
    this.init = () => new Promise((ok, no) => {
      vid.addEventListener("loadeddata", ok, { once: true }); vid.addEventListener("error", no, { once: true });
      vid.load(); vid.play().catch(() => {});
    });
    this.press = this.settle = () => {};
    this.step = () => {
      if (vid.paused && !calmIdle()) vid.play().catch(() => {});
      const p = pos() % tape.span, now = performance.now();
      let d = Math.abs(vid.currentTime - p); d = Math.min(d, tape.span - d);
      if (d > 0.12 && !vid.seeking && now - nudged > 1500) { vid.currentTime = p; nudged = now; }
    };
    this.pull = () => { if (vid.readyState >= 2) upload(texClean, vid); };
    this.draw = (now) => { this.pull(); paint(now, [texClean, 0, 0.5], melting ? [texClean, 0.5, 0.5] : null); };
    this.close = () => vid.pause();
  }
  const calmIdle = () => calm && !live;

  async function useLite() {
    if (player) player.close();
    const p = new LitePlayer();
    try { await p.init(); player = p; document.documentElement.dataset.mosh = "lite"; }
    catch (e) { fail("THE TAPE WON'T LOAD. TRY REFRESHING."); throw e; }
  }

  // ── the camera ──
  // The camera goes through a real video codec, live: every frame is compressed, then decompressed again, and holding
  // meddles with what the decompressor gets. Each movement is applied several times over, so you smear yourself. On each
  // cut of the song the last movement either runs on by itself, or the picture freezes for a third of a second and then
  // gets torn by whatever you do next. A fresh full picture only comes once the melt has healed.
  // Browsers that can't compress video do the same sums on the graphics chip: 16 px blocks, their movement, the rest.
  const camera = (() => {
    const W = 480, H = 848, BW = 30, BH = 53;
    let ready = false, P = {}, cur, prev, tcur, tprev, keep, mv, fb, fb2, out, raw;
    let stream = null, vid = null, facing = "user", seen = -1, since = 99, sincePress = 99, shotCam = -1, cuts = 0, frozen = false, fresh = 0, asking = 0;
    const VS2 = "attribute vec2 a; varying vec2 v; void main(){ v = a * .5 + .5; gl_Position = vec4(a, 0., 1.); }";
    const HEAD = "precision highp float; varying vec2 v; uniform sampler2D t, c, p, m; uniform vec4 crop; uniform float grade, res, seed; const vec2 S = vec2(480., 848.);";
    const COPY = HEAD + `void main(){
      vec3 q = texture2D(t, crop.xy + v * crop.zw).rgb;
      float l = mix(q.r, dot(q, vec3(.299, .587, .114)), grade);
      l = mix(l, clamp((pow(l, .95) - .5) * 1.10 + .47, 0., 1.), grade);
      l = 1. - (1. - l) * (1. - texture2D(c, v).r * res);
      gl_FragColor = vec4(vec3(l), 1.); }`;
    const MOVE = HEAD + `
      float sad(vec2 o, vec2 d){ float e = 0.;
        for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
          vec2 q = o + (vec2(float(x), float(y)) - 1.5) * 6.;
          e += abs(texture2D(c, q / S).r - texture2D(p, (q - d) / S).r); }
        return e / 16.; }
      void main(){
        vec2 o = floor(gl_FragCoord.xy) * 16. + 8., best = vec2(0.); float e = sad(o, best) * .85 - .004, st = 16.;
        for (int i = 0; i < 5; i++) { vec2 mid = best;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 d = mid + vec2(float(x), float(y)) * st;
            if (abs(d.x) < 31. && abs(d.y) < 31.) { float n = sad(o, d); if (n < e) { e = n; best = d; } } }
          st *= .5; }
        gl_FragColor = vec4(best / 64. + .5, clamp(sad(o, best) * 2., 0., 1.), 1.); }`;
    const MELT = HEAD + `
      void main(){
        vec4 k = texture2D(m, (floor(v * S / 16.) + .5) / vec2(30., 53.));
        vec2 d = floor((k.xy - .5) * 64. + .5) / S; float err = k.z * .5;
        vec2 q = clamp(v - d, vec2(.002), vec2(.998)), half_ = d == vec2(0.) ? vec2(0.) : .5 / S;
        float l = (texture2D(t, q + half_).r + texture2D(t, q - half_).r) * .5;      // softened as it moves, like a codec
        if (err > .015) {      // what movement can't explain, coarse and without fine noise, as a codec would keep it
          float r = 0.;
          for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
            vec2 o = (vec2(float(x), float(y)) * 2. - 1.) * 2.5 / S;
            r += texture2D(c, v + o).r - texture2D(p, v - d + o).r;
          }
          r *= .25; l += sign(r) * max(abs(r) - .025, 0.) * res;
        }
        gl_FragColor = vec4(vec3(clamp(l, 0., 1.)), 1.); }`;
    const TRACE = HEAD + `
      void main(){
        float l = texture2D(t, v).r, e = texture2D(c, v).r - texture2D(p, v).r;
        float n = fract(sin(dot(gl_FragCoord.xy + seed, vec2(12.9898, 78.233))) * 43758.5453) - .5;
        if (abs(e) > .02) l += e * res + n / 255.;
        gl_FragColor = vec4(vec3(clamp(l, 0., 1.)), 1.); }`;
    const program = (fs) => {
      const q = gl.createProgram();
      for (const [type, code] of [[gl.VERTEX_SHADER, VS2], [gl.FRAGMENT_SHADER, fs]]) {
        const sh = gl.createShader(type); gl.shaderSource(sh, code); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
        gl.attachShader(q, sh);
      }
      gl.bindAttribLocation(q, 0, "a"); gl.linkProgram(q);
      if (!gl.getProgramParameter(q, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(q));
      const u = {}; gl.useProgram(q);
      ["t", "c", "p", "m"].forEach((n, i) => gl.uniform1i(gl.getUniformLocation(q, n), i));
      for (const n of ["crop", "grade", "res", "seed"]) u[n] = gl.getUniformLocation(q, n);
      return { q, u };
    };
    const target = (w, h) => {
      const tex = texture(), f = gl.createFramebuffer();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { tex, f, w, h };
    };
    function setup() {
      if (ready) return;
      P = { copy: program(COPY), move: program(MOVE), melt: program(MELT), trace: program(TRACE) };
      [cur, prev, tcur, tprev, keep, fb, fb2, out] = Array.from({ length: 8 }, () => target(W, H)); mv = target(BW, BH); raw = texture();
      for (const f of [fb, fb2]) { gl.bindTexture(gl.TEXTURE_2D, f.tex); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); }
      gl.useProgram(prog); ready = true;
    }
    function pass(pr, to, texs, set) {
      gl.useProgram(pr.q); gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.w, to.h);
      texs.forEach((x, i) => { if (x) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); } });
      if (set) set(pr.u);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.activeTexture(gl.TEXTURE0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(prog);
    }
    const copy = (from, to, crop, grade, tapeTex) => pass(P.copy, to, [from, tapeTex], (u) => { gl.uniform4f(u.crop, ...crop); gl.uniform1f(u.grade, grade); gl.uniform1f(u.res, tapeTex ? TAPE : 0); });
    const texCam = texture();

    // ── the codec ──
    const small = document.createElement("canvas"); small.width = W; small.height = H;
    const sctx = small.getContext("2d", { alpha: false });
    const failed = new Set();
    let codec = null;
    async function startCodec() {
      if (codec || noCodec || !window.VideoEncoder || !window.VideoDecoder) return;
      for (const name of ["vp8", "avc1.42E01F"]) {
        if (failed.has(name)) continue;
        const cfg = { codec: name, width: W, height: H, bitrate: 2.5e6, framerate: 30, latencyMode: "realtime" };
        try { if (!(await VideoEncoder.isConfigSupported(cfg)).supported) continue; } catch (e) { continue; }
        const me = { ok: false, shown: false, last: null, fresh: true, late: 0, stamp: 0 };
        const bad = (e) => { console.warn("camera codec stopped:", name, e && e.message); if (codec === me) { failed.add(name); stopCodec(); wantKey = true; startCodec(); } };
        try {
          me.dec = new VideoDecoder({ error: bad, output: (f) => { try { if (codec === me) { upload(raw, f); me.shown = true; } } finally { f.close(); } } });
          me.enc = new VideoEncoder({ error: bad, output: (chunk, info) => {
            if (codec !== me) return;
            try {
              if (info && info.decoderConfig && !me.ok) { me.dec.configure({ ...info.decoderConfig, optimizeForLatency: true }); me.ok = true; }
              if (!me.ok) return;
              const key = chunk.type === "key";
              if (me.fresh && !key) return;
              if (key && melting && !me.fresh) return;       // never let a full picture in while it's melted
              me.fresh = false;
              if (!key) me.last = chunk;
              for (let i = key ? 1 : times; i > 0; i--) me.dec.decode(chunk);
            } catch (e) { bad(e); }
          } });
          me.enc.configure(cfg); codec = me; document.documentElement.dataset.cam = name; return;
        } catch (e) { for (const d of [me.enc, me.dec]) try { if (d) d.close(); } catch (e2) { /* never opened */ } }
      }
    }
    function stopCodec() {
      const me = codec; codec = null; document.documentElement.dataset.cam = "gpu";
      if (me) for (const d of [me.enc, me.dec]) try { if (d.state !== "closed") d.close(); } catch (e) { /* already closed */ }
    }
    let noCodec = new URLSearchParams(location.search).has("gpu"), mode = "", times = 1, wantKey = true;   // ?gpu tests the backup
    function compress(crop) {
      const [x, y, w, h] = crop, vw = vid.videoWidth, vh = vid.videoHeight;
      sctx.setTransform(w < 0 ? -1 : 1, 0, 0, 1, w < 0 ? W : 0, 0);
      sctx.drawImage(vid, (w < 0 ? x + w : x) * vw, y * vh, Math.abs(w) * vw, h * vh, 0, 0, W, H);
      codec.late = codec.enc.encodeQueueSize > 6 || codec.dec.decodeQueueSize > 30 ? codec.late + 1 : 0;
      if (codec.late > 60) { console.warn("camera codec too slow"); noCodec = true; stopCodec(); return; }
      if (codec.enc.encodeQueueSize > 6) return;
      const f = new VideoFrame(small, { timestamp: codec.stamp += 33333 });
      codec.enc.encode(f, { keyFrame: wantKey }); wantKey = false; f.close();
    }

    async function on(side) {
      const ask = ++asking;
      setup();
      if (stream) stream.getTracks().forEach((k) => k.stop());
      const got = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: side, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
      if (ask !== asking) { got.getTracks().forEach((k) => k.stop()); return; }
      stream = got;
      if (!vid) { vid = document.createElement("video"); vid.muted = vid.playsInline = true; vid.setAttribute("playsinline", ""); vid.setAttribute("muted", ""); }
      vid.srcObject = stream; await vid.play(); await startCodec(); wantKey = true;
      const real = stream.getVideoTracks()[0].getSettings().facingMode;
      facing = side; seen = -1; fresh = 0; api.mirror = (real || side) !== "environment";
      stream.getVideoTracks()[0].addEventListener("ended", () => { if (cam && stream === got) setCam(false); });
    }
    function off() { asking++; stopCodec(); if (stream) stream.getTracks().forEach((k) => k.stop()); stream = null; if (vid) vid.srcObject = null; }

    function step(want) {
      if (want === seen || !vid || vid.readyState < 2) return;
      seen = want;
      [cur, prev] = [prev, cur]; [tcur, tprev] = [tprev, tcur];
      upload(texCam, vid);
      // fill the tall frame from whatever shape the camera gives
      const a = vid.videoWidth / vid.videoHeight, b = W / H, w = a > b ? b / a : 1, h = a > b ? 1 : a / b;
      const crop = api.mirror ? [0.5 + w / 2, 0.5 - h / 2, -w, h] : [0.5 - w / 2, 0.5 - h / 2, w, h];
      copy(texCam, cur, crop, 1);
      if (player.pull) player.pull();
      copy(player.tex, tcur, [0, 0, player.part, 1], 0);
      if (++fresh < 3) { copy(cur.tex, fb, [0, 0, 1, 1], 0); return; }      // nothing to compare with yet
      const [shot, j] = lookup[want % tape.frames];
      if (melting && shot !== shotCam) { if (held && shotCam >= 0) { since = -1; cuts++; } shotCam = shot; }
      since++;
      const onCut = held && since < (cuts % 2 ? 12 : 9);
      mode = !onCut ? "" : cuts % 2 ? "glide" : "freeze";
      times = held ? (sincePress++ < 30 || since < 40 ? STRETCH : 2) : 1;
      if (codec) {
        // frozen or gliding: nothing new is compressed, so the next frame holds everything that moved meanwhile
        if (mode === "glide" && codec.last && codec.ok) { try { codec.dec.decode(codec.last); } catch (e) { stopCodec(); } }
        else if (mode !== "freeze") compress(crop);
        if (codec && codec.shown) copy(raw, out, [0, 0, 1, 1], 1, melting ? tcur.tex : null);
        if (codec) return;
        copy(out.tex, fb, [0, 0, 1, 1], 0); frozen = false;      // carry on from the same picture in the backup
      }
      if (!melting) return;
      if (frozen && mode !== "freeze") { frozen = false; find(cur, keep); apply(cur, keep, 1); }      // one big movement, from the frozen frame to now
      else if (mode === "freeze") { if (!frozen) { frozen = true; copy(prev.tex, keep, [0, 0, 1, 1], 0); } return; }
      else if (mode === "glide") apply(cur, prev, 2, 0);
      else { find(cur, prev); apply(cur, prev, times); }
      if (TAPE && j > 2) {
        pass(P.trace, fb2, [fb.tex, tcur.tex, tprev.tex], (u) => { gl.uniform1f(u.res, TAPE); gl.uniform1f(u.seed, want % 97); });
        [fb, fb2] = [fb2, fb];
      }
    }
    const find = (now, was) => pass(P.move, mv, [null, now.tex, was.tex, null]);      // where did each block go?
    function apply(now, was, n, res) {                                            // push the melted picture that way
      for (let i = 0; i < n; i++) {
        pass(P.melt, fb2, [fb.tex, now.tex, was.tex, mv.tex], (u) => gl.uniform1f(u.res, res === undefined ? 1 : res));
        [fb, fb2] = [fb2, fb];
      }
    }
    const api = {
      mirror: true, on, off, step,
      press: (again) => { since = 99; sincePress = 0; shotCam = -1; cuts = 0; frozen = false; if (!again && fresh >= 1) copy(cur.tex, fb, [0, 0, 1, 1], 0); },
      settle: () => { wantKey = true; },
      draw: (now) => paint(now, [cur.tex, 0, 1], !melting ? null : codec ? (codec.shown ? [out.tex, 0, 1] : null) : [fb.tex, 0, 1]),
      flip: () => on(facing === "user" ? "environment" : "user"),
    };
    return api;
  })();

  const camBtn = $("m-cam"), flipBtn = $("m-flip"), msgEl = $("m-msg");
  let msgTimer = 0;
  function say(text, ms) { msgEl.textContent = text; msgEl.hidden = !text; clearTimeout(msgTimer); if (text) msgTimer = setTimeout(() => { msgEl.hidden = true; }, ms || 5000); }
  const INAPP = /musical_ly|Bytedance|TikTok|Instagram|FBAN|FBAV|Snapchat/i.test(navigator.userAgent);
  // apps that show pages inside themselves usually can't save files at all
  const BOXED = INAPP || /; wv\)/.test(navigator.userAgent) || (/iPhone|iPad|iPod/.test(navigator.userAgent) && !/Safari\//.test(navigator.userAgent));
  const OUTSIDE = "OPEN THIS PAGE IN SAFARI OR CHROME";
  const camError = (e) => say(
    e && e.name === "NotAllowedError" ? (INAPP ? "THIS APP BLOCKS THE CAMERA. " + OUTSIDE : "CAMERA IS BLOCKED. ALLOW IT IN YOUR BROWSER SETTINGS")
    : e && e.name === "NotFoundError" ? "NO CAMERA FOUND"
    : INAPP ? OUTSIDE + " TO USE THE CAMERA" : "THE CAMERA WON'T START. IS ANOTHER APP USING IT?", 7000);
  async function setCam(want) {
    snap();
    if (!want) { cam = null; camera.off(); }
    else {
      camBtn.disabled = true;
      try { await camera.on("user"); snap(); cam = camera; say("HOLD TO MELT YOURSELF"); if (ac && !reviewing) ac.resume(); }
      catch (e) { camera.off(); camError(e); }
      camBtn.disabled = false;
    }
    camBtn.setAttribute("aria-pressed", !!cam); camBtn.textContent = cam ? "CAMERA OFF" : "CAMERA";
    flipBtn.hidden = true;
    if (cam) try {      // only offer FLIP when there is a second camera
      const n = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput").length;
      flipBtn.hidden = !cam || n < 2 || !matchMedia("(pointer: coarse)").matches;
    } catch (e) { /* leave it hidden */ }
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) camBtn.hidden = true;
  camBtn.addEventListener("click", () => setCam(!cam));
  flipBtn.addEventListener("click", async () => {
    snap(); flipBtn.disabled = true;
    try { await camera.flip(); } catch (e) { await setCam(false); camError(e); }
    flipBtn.disabled = false;
  });

  // ── recording: one pass of the song, from the top ──
  const recBtn = $("m-rec"), recT = $("m-rec-t"), countEl = $("m-count"), takeEl = $("m-take"), clip = $("m-clip"),
        saveBtn = $("m-save"), shareBtn = $("m-share"), againBtn = $("m-again"), takeMsg = $("m-take-msg");
  const film = document.createElement("canvas"); film.width = 720; film.height = 1280;
  const pen = film.getContext("2d");
  // H.264 with AAC first: the one kind of MP4 every gallery and app takes. A bare "video/mp4" can hide other formats
  const TYPES = ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/mp4;codecs=avc1.4D401F,mp4a.40.2", "video/mp4;codecs=avc1.64001F,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4;codecs=avc1.42E01F,opus", "video/mp4;codecs=avc1.64001F,opus", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  const TYPE = window.MediaRecorder && film.captureStream && MediaRecorder.isTypeSupported ? TYPES.find((x) => MediaRecorder.isTypeSupported(x)) : null;
  if (!TYPE) recBtn.hidden = true;
  let counting = 0, file = null, clipUrl = "";

  const drawFilm = () => pen.drawImage(view, 0, 0, 720, 1280);      // just the picture: no text in saved videos
  function playFromTop() {
    if (!ac || !songIn) { startedAt = performance.now(); return; }
    if (src) { try { src.stop(); } catch (e) { /* not started */ } src.disconnect(); }
    src = ac.createBufferSource(); src.buffer = songIn; src.loop = true;
    src.loopStart = SONG_PAD; src.loopEnd = SONG_PAD + tape.loop;
    src.connect(lp); t0 = ac.currentTime + 0.06; src.start(t0, SONG_PAD);
  }
  function recUi() {
    const busy = !!(rec || counting);
    recBtn.classList.toggle("on", busy); if (!busy) recT.textContent = "REC";
    camBtn.disabled = flipBtn.disabled = busy;
  }
  function countIn() {
    if (BOXED) say("THIS APP MAY NOT SAVE VIDEOS. " + OUTSIDE, 8000);
    let n = 3;
    snap(); recT.textContent = "CANCEL"; countEl.hidden = false; countEl.textContent = n;
    counting = setInterval(() => {
      if (--n) { countEl.textContent = n; return; }
      stopCount(); roll();
    }, 800);
    recUi();
  }
  function stopCount() { clearInterval(counting); counting = 0; countEl.hidden = true; recUi(); }
  function roll() {
    snap(); fxN = 0;
    let s = null;
    try {
      s = film.captureStream(30);
      if (songOut) s.addTrack(songOut.stream.getAudioTracks()[0]);
      const m = new MediaRecorder(s, { mimeType: TYPE, videoBitsPerSecond: 8e6, audioBitsPerSecond: 192e3 }), bits = [];
      m.ondataavailable = (e) => { if (e.data && e.data.size) bits.push(e.data); };
      m.onerror = () => stopRec();
      m.onstop = () => {
        s.getVideoTracks().forEach((k) => k.stop());
        if (!bits.length) { say("THAT DIDN'T RECORD. TRY AGAIN"); return; }
        const mp4 = /mp4/.test(m.mimeType || TYPE), type = mp4 ? "video/mp4" : "video/webm";
        file = new File(bits, "yuusef-mosh-" + new Date().toTimeString().slice(0, 8).replace(/:/g, "") + "." + (mp4 ? "mp4" : "webm"), { type });
        review();
      };
      playFromTop(); rec = { m, from: performance.now() };
      (cam || player).draw(performance.now()); drawFilm(); m.start(1000);      // paint first, or the clip opens on black
      holdBtn.focus({ preventScroll: true });   // so the space bar melts instead of stopping
    } catch (e) { rec = null; if (s) s.getVideoTracks().forEach((k) => k.stop()); say("THIS BROWSER CAN'T RECORD. " + OUTSIDE); }
    recUi();
  }
  function stopRec() {
    if (!rec) return;
    const { m } = rec; rec = null; snap(); recUi();
    if (m.state !== "inactive") m.stop();
  }
  function review() {
    reviewing = true; snap(); if (ac) ac.suspend();
    clipUrl = URL.createObjectURL(file); clip.src = clipUrl; takeEl.hidden = false; holdBtn.disabled = true;
    clip.play().catch(() => {});
    shareBtn.hidden = IOS || !canShare(); tell("");
    saveBtn.focus({ preventScroll: true });
  }
  recBtn.addEventListener("click", () => { if (counting) stopCount(); else if (rec) stopRec(); else countIn(); });
  againBtn.addEventListener("click", () => {
    clip.pause(); clip.removeAttribute("src"); clip.load();
    const old = clipUrl; setTimeout(() => URL.revokeObjectURL(old), 60000); clipUrl = "";      // a download may still be reading it file = null;
    takeEl.hidden = true; holdBtn.disabled = false; reviewing = false; if (ac) ac.resume();
  });
  // iPhone: only the share sheet can put a video in Photos ("Save Video"). Everywhere else: a normal download, because
  // Android's share sheet has nowhere to save to. Android and computers that can share get a separate SHARE button.
  const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const ANDROID = /Android/i.test(navigator.userAgent);
  const canShare = () => { try { return !!(file && navigator.canShare && navigator.share && navigator.canShare({ files: [file] })); } catch (e) { return false; } };
  const tell = (text) => { takeMsg.textContent = text; takeMsg.hidden = !text; };
  async function share(saving) {
    try { await navigator.share({ files: [file] }); tell(""); return true; }
    catch (e) {
      if (e.name !== "AbortError") return false;
      tell(saving ? "NOT SAVED YET. TAP SAVE, THEN \u201CSAVE VIDEO\u201D" : ""); return true;
    }
  }
  function download() {
    const a = document.createElement("a"); a.href = clipUrl; a.download = file.name; document.body.append(a); a.click(); a.remove();
    tell(BOXED ? "NOTHING SAVED? " + OUTSIDE : ANDROID ? "CHECK YOUR GALLERY OR DOWNLOADS" : IOS ? "CHECK THE FILES APP, UNDER DOWNLOADS" : "CHECK YOUR DOWNLOADS");
  }
  saveBtn.addEventListener("click", async () => {
    if (!file) return;
    if (IOS && canShare() && await share(true)) return;
    download();
  });
  shareBtn.addEventListener("click", async () => { if (file && !(await share(false))) tell("SHARING DIDN'T WORK. TAP SAVE INSTEAD"); });
  addEventListener("pagehide", () => camera.off());

  // ── the hold ──
  function press() {
    if (held || !player || reviewing) return;
    const again = melting, now = performance.now();
    held = melting = true; if (!again) heal = 0;
    nextFx(now); cam ? cam.press(again) : player.press();
    if (live) {
      stage.classList.add("held"); holdBtn.classList.add("on");
      stateEl.textContent = "TRACKING LOST"; holdBtn.textContent = "LET GO TO HEAL";
      if (lp) lp.frequency.setTargetAtTime(MUFFLE, ac.currentTime, 0.05);
    }
  }
  function release() {
    if (!held) return;
    held = false; letGo = performance.now();
    stage.classList.remove("held"); holdBtn.classList.remove("on");
    stateEl.textContent = "PLAY \u25B6"; holdBtn.textContent = "HOLD TO MELT";
    if (lp) lp.frequency.setTargetAtTime(OPEN, ac.currentTime, 0.02);
  }
  // end the melt at once, with no linger: changing camera, starting or ending a recording
  function snap() { release(); if (melting) { melting = false; heal = 1; player.settle(); camera.settle(); } }
  function healing(now) {
    const dt = Math.min(0.1, (now - lastNow) / 1000); lastNow = now;
    if (!melting) return;
    if (held) { heal = Math.max(0, heal - dt / 0.12); return; }
    const t = (now - letGo) / 1000 - LINGER;
    if (t > 0) heal = Math.max(heal, t / HEAL);
    if (heal >= 1) snap();
  }
  for (const el of [stage, holdBtn]) {
    el.addEventListener("pointerdown", (e) => {
      if (!live || e.button || (el === stage && e.target.closest("button, .m-take"))) return;
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
      press();
    });
    for (const n of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(n, () => { if (live) release(); });
    el.addEventListener("contextmenu", (e) => { if (!e.target.closest(".m-take")) e.preventDefault(); });
  }
  const isKey = (e) => e.code === "Space" || (e.code === "Enter" && document.activeElement === holdBtn);
  const elsewhere = (e) => e.target.closest && e.target.closest("a, button") && e.target !== holdBtn;
  addEventListener("keydown", (e) => { if (live && isKey(e) && !elsewhere(e)) { e.preventDefault(); press(); } });
  addEventListener("keyup", (e) => { if (live && isKey(e)) { if (!elsewhere(e)) e.preventDefault(); release(); } });
  addEventListener("blur", () => { if (live) release(); });
  document.addEventListener("visibilitychange", () => {
    if (live) release();
    if (document.hidden) { snap(); if (counting) stopCount(); stopRec(); }
    if (ac) document.hidden || reviewing ? ac.suspend() : ac.resume();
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
      lp.connect(gain).connect(ac.destination);
      if (ac.createMediaStreamDestination) {      // recordings get the song straight, even with SOUND OFF
        const g = ac.createGain(); g.gain.value = 0.75; songOut = ac.createMediaStreamDestination(); lp.connect(g).connect(songOut);
      }
      songIn = buf; playFromTop();
      soundBtn.hidden = false;
    } catch (e) { src = lp = gain = songIn = songOut = null; startedAt = performance.now(); }   // no sound? the picture still works
    snap();
    live = true; card.hidden = true; $("m-tools").hidden = false; holdBtn.disabled = false; stage.classList.add("live");
    holdBtn.focus({ preventScroll: true });
  });
  soundBtn.addEventListener("click", () => {
    muted = !muted; soundBtn.textContent = muted ? "SOUND OFF" : "SOUND ON"; soundBtn.setAttribute("aria-pressed", muted);
    if (gain) gain.gain.setTargetAtTime(muted ? 0 : 0.8, ac.currentTime, 0.02);
  });

  // ── every screen refresh ──
  function tick(now) {
    requestAnimationFrame(tick);
    if (!player || document.hidden || reviewing) return;
    const p = calmIdle() ? 2 : pos(), want = Math.floor((p / tape.span) * tape.frames);
    healing(now);
    const shot = lookup[want % tape.frames][0];
    if (shot !== shotNow) { shotNow = shot; if (held) nextFx(now); }      // a new effect lands with each cut
    player.step(want);
    if (cam) cam.step(want);
    // before the tap, the tape melts by itself: about 2 s melted, then it heals
    if (!live && !calm) { const m = p % 5.8 > 1.2 && p % 5.8 < 3.2; if (m !== held) m ? press() : release(); }
    (cam || player).draw(now);
    if (rec) {
      drawFilm();
      const t = (now - rec.from) / 1000; recT.textContent = "STOP 0:" + String(Math.max(0, Math.ceil(tape.loop - t))).padStart(2, "0");
      if (t >= tape.loop) stopRec();
    }
    const s = Math.floor(p % tape.loop); tcEl.textContent = "0:" + String(s).padStart(2, "0");
  }

  function fail(msg) { startBtn.disabled = true; startBtn.textContent = msg; }
  const get = async (f, as) => { const r = await fetch(MEDIA + f); if (!r.ok) throw new Error(f + " " + r.status); return r[as](); };
  let song = null;
  (async () => {
    try {
      song = get("song.m4a", "arrayBuffer"); song.catch(() => {});
      tape = await get("tape.json", "json");
      tape.span = tape.loop * (tape.passes || 1);      // the footage takes two passes of the song before it repeats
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
