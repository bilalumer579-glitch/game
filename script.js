/* =====================================================================
   Khadija's Adventure ❤️  —  vanilla JavaScript endless runner
   ---------------------------------------------------------------------
   REPLACE YOUR ASSETS HERE. Put files in the "assets" folder and keep the
   names below, or change the paths. Missing optional files fall back to
   drawn graphics / a soft chime, so the game never shows a broken image.
   ===================================================================== */
const ASSETS = {
  player: "assets/player.png",         // Khadija – main runner
  companion: "assets/companion.png",   // Shayan – appears when a gift is collected
  gift: "assets/gift.png",             // optional gift picture
  background: "assets/background.png", // optional background picture (scrolls smoothly)
  giftSound: "assets/gift.mp3",        // gift collection sound (also set in index.html <audio>)
};
const NAMES = { player: "Khadija", companion: "Shayan" };
const GIFT_EVERY_M = 100;   // a gift every 100 meters
const PX_PER_M = 42;        // world pixels per meter

/* ---------- setup ---------- */
const cv = document.getElementById("game");
const ctx = cv.getContext("2d");
let W = 0, H = 0, DPR = 1, GROUND = 0, S = 1; // S = scale factor for sizes
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = W * DPR; cv.height = H * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  S = Math.max(0.6, Math.min(1.3, H / 800));
  GROUND = Math.round(H * 0.8);
}
window.addEventListener("resize", resize);
resize();

function loadImg(src) {
  const img = new Image();
  img.ok = false;
  img.onload = () => (img.ok = true);
  img.src = src;
  return img;
}
const IMG = {
  player: loadImg(ASSETS.player),
  companion: loadImg(ASSETS.companion),
  gift: loadImg(ASSETS.gift),
  background: loadImg(ASSETS.background),
};

/* ---------- sound (unlocked after first interaction) ---------- */
const audioEl = document.getElementById("giftSound");
audioEl.src = ASSETS.giftSound;
let audioFileOk = true;
audioEl.addEventListener("error", () => (audioFileOk = false));
let soundOn = true, actx = null, unlocked = false;
function unlockAudio() {
  if (unlocked) return;
  unlocked = true;
  try { actx = new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch (e) {}
  // prime the <audio> element so later play() calls are allowed
  audioEl.muted = true;
  const p = audioEl.play();
  if (p && p.then) p.then(() => { audioEl.pause(); audioEl.currentTime = 0; audioEl.muted = false; }).catch(() => { audioEl.muted = false; });
  else audioEl.muted = false;
}
["pointerdown", "keydown", "touchstart"].forEach((e) => window.addEventListener(e, unlockAudio, { once: false }));
function chime() {
  if (!actx) return;
  const t = actx.currentTime;
  [523, 659, 784, 1046].forEach((f, i) => {
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = "sine"; o.frequency.value = f;
    g.gain.setValueAtTime(0, t + i * 0.09);
    g.gain.linearRampToValueAtTime(0.25, t + i * 0.09 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.09 + 0.6);
    o.connect(g).connect(actx.destination); o.start(t + i * 0.09); o.stop(t + i * 0.09 + 0.7);
  });
}
function blip(f = 880) {
  if (!soundOn || !actx) return;
  const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
  o.frequency.value = f; g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
  o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.16);
}
function playGiftSound() {
  if (!soundOn) return;
  if (audioFileOk) {
    audioEl.currentTime = 0;
    const p = audioEl.play();
    if (p && p.catch) p.catch(() => chime());
  } else chime();
}

/* ---------- game state ---------- */
let state = "start"; // start | play | pause | over
let player, obstacles, coins, gifts, holes, particles, hearts, celebrate;
let worldX, speed, coinCount, giftCount, nextSpawnX, nextGiftM, lastT = 0, time = 0, timeScale = 1;
const keys = {};

function reset() {
  player = { x: 0, offset: 0, y: GROUND, vy: 0, w: 70, h: 130, jumps: 0, slide: 0, onGround: true };
  obstacles = []; coins = []; gifts = []; holes = []; particles = []; hearts = [];
  celebrate = null; worldX = 0; speed = 7; coinCount = 0; giftCount = 0; time = 0; timeScale = 1;
  nextSpawnX = 900; nextGiftM = GIFT_EVERY_M;
  for (let m = GIFT_EVERY_M; m <= 400; m += GIFT_EVERY_M) addGift(m);
}
function addGift(m) { gifts.push({ m, wx: m * PX_PER_M, taken: false }); }
const distM = () => Math.floor(worldX / PX_PER_M);
const difficulty = () => Math.min(1, distM() / 2500); // 0 → 1 over 2.5 km

/* ---------- level generation ---------- */
function nearGift(wx, pad) { return gifts.some((g) => Math.abs(g.wx - wx) < pad); }
function spawn() {
  const ahead = worldX + W + 600;
  while (nextSpawnX < ahead) {
    const d = difficulty();
    const x = nextSpawnX;
    if (nearGift(x, 380)) { nextSpawnX += 420; continue; } // keep a clear lane around gifts
    const r = Math.random();
    const opts = ["crate", "spikes", "coins"];
    if (distM() > 60) opts.push("hole", "bar");
    if (distM() > 150) opts.push("bird", "double");
    if (distM() > 300) opts.push("roller", "hole", "pillar");
    const type = opts[Math.floor(r * opts.length)];
    let width = 0;
    switch (type) {
      case "crate": obstacles.push({ type, wx: x, w: 60, h: 60, y: 0 }); width = 60; break;
      case "double": obstacles.push({ type: "crate", wx: x, w: 60, h: 60, y: 0 }, { type: "crate", wx: x, w: 60, h: 60, y: 60 }); width = 60; break;
      case "pillar": obstacles.push({ type: "crate", wx: x, w: 60, h: 60, y: 0 }, { type: "crate", wx: x, w: 60, h: 60, y: 60 }, { type: "crate", wx: x + 60, w: 60, h: 60, y: 0 }); width = 120; break;
      case "spikes": { const n = 2 + Math.floor(Math.random() * (2 + d * 3)); obstacles.push({ type, wx: x, w: 34 * n, h: 34, y: 0 }); width = 34 * n; break; }
      case "bar": obstacles.push({ type, wx: x, w: 50, h: 40, y: 78 }); width = 50; break; // slide under or jump over
      case "bird": obstacles.push({ type, wx: x, w: 54, h: 40, y: 120, base: 110 + Math.random() * 60, ph: Math.random() * 6 }); width = 60; break;
      case "roller": obstacles.push({ type, wx: x, w: 54, h: 54, y: 0, vx: -2 - d * 3 }); width = 60; break;
      case "hole": { const hw = 130 + Math.random() * (60 + d * 110); holes.push({ wx: x, w: hw }); width = hw;
        for (let i = 0; i < 4; i++) coins.push({ wx: x + hw * (i / 3), y: 150 + Math.sin((i / 3) * Math.PI) * 40, taken: false }); break; }
      case "coins": for (let i = 0; i < 6; i++) coins.push({ wx: x + i * 46, y: 40 + (i % 2) * 0, taken: false }); width = 260; break;
    }
    // floating coin arcs above obstacles
    if (type !== "coins" && type !== "hole" && Math.random() < 0.6)
      for (let i = 0; i < 3; i++) coins.push({ wx: x - 40 + i * (width / 2 + 40), y: 170, taken: false });
    const gap = (520 - d * 230) + Math.random() * (380 - d * 150);
    nextSpawnX = x + width + gap;
  }
  // keep a stock of future gifts
  const last = gifts[gifts.length - 1];
  if (last && last.wx < worldX + W * 4) addGift(last.m + GIFT_EVERY_M);
  // cleanup
  obstacles = obstacles.filter((o) => o.wx + o.w > worldX - 300);
  coins = coins.filter((c) => c.wx > worldX - 300 && !c.taken);
  holes = holes.filter((h) => h.wx + h.w > worldX - 300);
  gifts = gifts.filter((g) => !g.taken || g.wx > worldX - 300);
}

/* ---------- input ---------- */
function jump() {
  if (state !== "play" || celebrate) return;
  if (player.onGround || player.jumps < 2) {
    player.vy = player.jumps === 0 ? -19 : -16; player.jumps++; player.onGround = false; player.slide = 0;
    blip(660 + player.jumps * 120); puff(screenX(), player.y, "#fff", 6);
  }
}
function slide() { if (state === "play") { player.slide = 40; if (!player.onGround) player.vy += 10; } }
window.addEventListener("keydown", (e) => {
  keys[e.code] = true;
  if (["ArrowUp", "KeyW", "Space"].includes(e.code)) { e.preventDefault(); if (state === "start" || state === "over") start(); else jump(); }
  if (["ArrowDown", "KeyS"].includes(e.code)) { e.preventDefault(); slide(); }
  if (e.code === "KeyP" || e.code === "Escape") togglePause();
});
window.addEventListener("keyup", (e) => (keys[e.code] = false));
let touchY = null;
cv.addEventListener("touchstart", (e) => { touchY = e.touches[0].clientY; }, { passive: true });
cv.addEventListener("touchend", (e) => {
  const dy = e.changedTouches[0].clientY - (touchY ?? 0);
  if (dy > 40) slide(); else jump();
});
cv.addEventListener("mousedown", () => jump());

/* ---------- UI ---------- */
const $ = (id) => document.getElementById(id);
function start() {
  unlockAudio(); reset(); state = "play";
  ["startScreen", "overScreen", "pauseScreen"].forEach((s) => $(s).classList.add("hidden"));
  $("hud").classList.remove("hidden");
  goFullscreen();
}
function goFullscreen() {
  const el = document.documentElement;
  if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen().catch(() => {});
}
function togglePause() {
  if (state === "play") { state = "pause"; $("pauseScreen").classList.remove("hidden"); $("pauseBtn").textContent = "▶"; }
  else if (state === "pause") { state = "play"; $("pauseScreen").classList.add("hidden"); $("pauseBtn").textContent = "⏸"; lastT = performance.now(); }
}
function gameOver(reason) {
  state = "over";
  $("overText").innerHTML = `${reason}<br/>You ran <b>${distM()} m</b>, collected <b>${giftCount}</b> gift${giftCount === 1 ? "" : "s"} and <b>${coinCount}</b> coins.`;
  $("overScreen").classList.remove("hidden"); $("banner").classList.add("hidden");
}
$("playBtn").onclick = start;
$("againBtn").onclick = start;
$("resumeBtn").onclick = togglePause;
$("pauseBtn").onclick = togglePause;
$("restartBtn").onclick = start;
$("soundBtn").onclick = () => { soundOn = !soundOn; $("soundBtn").textContent = soundOn ? "🔊" : "🔇"; if (!soundOn) audioEl.pause(); };

/* ---------- helpers ---------- */
const screenX = () => W * 0.24 + player.offset;
const toScreen = (wx) => wx - worldX + W * 0.24;
function inHole(wx) { return holes.some((h) => wx > h.wx + 12 && wx < h.wx + h.w - 12); }
function puff(x, y, color, n) { for (let i = 0; i < n; i++) particles.push({ x, y, vx: (Math.random() - 0.5) * 6, vy: -Math.random() * 5, life: 1, color, r: 3 + Math.random() * 4 }); }
function hitbox() {
  const w = player.w * S * 0.6, h = (player.slide > 0 ? player.h * 0.5 : player.h) * S * 0.85;
  return { x: screenX() - w / 2, y: player.y - h, w, h };
}
function overlap(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }
function obsBox(o) {
  const x = toScreen(o.wx), w = o.w * S, h = o.h * S, y = GROUND - o.y * S - h;
  return { x: x + 6, y: y + 6, w: w - 12, h: h - 10 };
}

/* ---------- gift celebration ---------- */
function collectGift(g) {
  g.taken = true; giftCount++; nextGiftM = g.m + GIFT_EVERY_M;
  playGiftSound();
  celebrate = { t: 0, dur: 1.2, m: g.m };
  for (let i = 0; i < 26; i++) hearts.push({ x: screenX() + 80, y: player.y - 100, vx: (Math.random() - 0.5) * 8, vy: -Math.random() * 7 - 2, life: 1, s: 10 + Math.random() * 14, hue: 330 + Math.random() * 30 });
  for (let i = 0; i < 40; i++) particles.push({ x: screenX(), y: player.y - 80, vx: (Math.random() - 0.5) * 12, vy: -Math.random() * 10, life: 1.4, color: `hsl(${Math.random() * 360},90%,65%)`, r: 3 + Math.random() * 3 });
}

/* ---------- update ---------- */
function update(dt) {
  time += dt;
  const d = difficulty();
  // short slow-motion during the celebration (~1 second)
  if (celebrate) {
    celebrate.t += dt / 60;
    timeScale = celebrate.t < celebrate.dur ? 0.15 : Math.min(1, timeScale + 0.05);
    if (celebrate.t > celebrate.dur + 0.4) { celebrate = null; timeScale = 1; }
  }
  const k = dt * timeScale;
  speed = 7 + d * 7;
  worldX += speed * k;

  // left / right movement
  const maxOff = W * 0.25;
  if (keys.ArrowRight || keys.KeyD) player.offset = Math.min(maxOff, player.offset + 6 * k);
  if (keys.ArrowLeft || keys.KeyA) player.offset = Math.max(-W * 0.12, player.offset - 6 * k);

  // gravity
  player.vy += 0.95 * k * (keys.ArrowUp || keys.KeyW || keys.Space ? 0.8 : 1);
  player.y += player.vy * k;
  const pwx = worldX + player.offset;
  const overHole = inHole(pwx);
  if (!overHole && player.y >= GROUND && player.vy >= 0 && player.y - player.vy * k <= GROUND + 4) {
    if (!player.onGround) puff(screenX(), GROUND, "#ffe8f0", 5);
    player.y = GROUND; player.vy = 0; player.onGround = true; player.jumps = 0;
  } else if (player.y < GROUND || overHole) player.onGround = false;
  if (player.slide > 0) player.slide -= k;
  if (player.y > H + 150) return gameOver("Khadija fell into a gap!");

  // obstacles
  const pb = hitbox();
  for (const o of obstacles) {
    if (o.type === "bird") o.y = o.base + Math.sin(time * 0.06 + o.ph) * 40;
    if (o.type === "roller") o.wx += o.vx * k;
    if (overlap(pb, obsBox(o))) return gameOver(o.type === "spikes" ? "Ouch! Watch out for the spikes." : "Khadija bumped into an obstacle!");
  }
  // coins
  for (const c of coins) {
    if (c.taken) continue;
    const cx = toScreen(c.wx), cy = GROUND - c.y * S;
    if (Math.abs(cx - screenX()) < 40 * S && cy > pb.y - 20 && cy < pb.y + pb.h + 20) { c.taken = true; coinCount++; blip(1200); puff(cx, cy, "#ffd84d", 5); }
  }
  // gifts: collected on touch; each milestone only once
  for (const g of gifts) {
    if (g.taken) continue;
    if (worldX + player.offset >= g.wx - 30) collectGift(g);
  }
  // banner when a gift is close
  const upcoming = gifts.find((g) => !g.taken);
  const near = upcoming && upcoming.wx - worldX < 30 * PX_PER_M && upcoming.wx - worldX > 0;
  $("banner").classList.toggle("hidden", !near && !celebrate);
  $("banner").textContent = celebrate ? `🎁 Gift #${giftCount} collected! ❤️` : `${NAMES.companion}, Collect Your Gift! 🎁`;

  // particles
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 0.3 * dt; p.life -= 0.025 * dt; }
  particles = particles.filter((p) => p.life > 0);
  for (const h of hearts) { h.x += h.vx * dt * 0.6; h.y += h.vy * dt * 0.6; h.vy += 0.08 * dt; h.life -= 0.012 * dt; }
  hearts = hearts.filter((h) => h.life > 0);

  spawn();
  $("dist").textContent = distM() + " m";
  $("next").textContent = Math.max(0, nextGiftM - distM()) + " m";
  $("gifts").textContent = "🎁 " + giftCount;
  $("coins").textContent = "🪙 " + coinCount;
}

/* ---------- drawing ---------- */
const clouds = Array.from({ length: 8 }, () => ({ x: Math.random() * 2000, y: Math.random() * 0.35, s: 0.6 + Math.random() * 0.8 }));
const decoSeed = Array.from({ length: 60 }, () => Math.random());
function heartPath(x, y, s) {
  ctx.beginPath(); ctx.moveTo(x, y + s * 0.3);
  ctx.bezierCurveTo(x, y, x - s / 2, y, x - s / 2, y + s * 0.3);
  ctx.bezierCurveTo(x - s / 2, y + s * 0.6, x, y + s * 0.8, x, y + s);
  ctx.bezierCurveTo(x, y + s * 0.8, x + s / 2, y + s * 0.6, x + s / 2, y + s * 0.3);
  ctx.bezierCurveTo(x + s / 2, y, x, y, x, y + s * 0.3); ctx.closePath();
}
function drawBackground() {
  const wx = worldX || time * 2;
  if (IMG.background.ok) { // your own background picture, scrolling smoothly
    const ih = H, iw = IMG.background.width * (H / IMG.background.height);
    const off = -((wx * 0.3) % iw);
    for (let x = off; x < W; x += iw) ctx.drawImage(IMG.background, x, 0, iw, ih);
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, GROUND);
    g.addColorStop(0, "#ff9ec4"); g.addColorStop(0.45, "#ffc9a8"); g.addColorStop(1, "#ffe9b8");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // sun
    ctx.fillStyle = "rgba(255,250,210,.9)"; ctx.beginPath(); ctx.arc(W * 0.78, H * 0.22, 60 * S, 0, 7); ctx.fill();
    ctx.fillStyle = "rgba(255,250,210,.25)"; ctx.beginPath(); ctx.arc(W * 0.78, H * 0.22, 100 * S, 0, 7); ctx.fill();
    // clouds
    ctx.fillStyle = "rgba(255,255,255,.85)";
    for (const c of clouds) {
      const x = ((c.x - wx * 0.08 - time * 0.3) % (W + 300) + W + 300) % (W + 300) - 150, y = c.y * H + 30;
      ctx.beginPath(); ctx.arc(x, y, 30 * c.s, 0, 7); ctx.arc(x + 35 * c.s, y - 12 * c.s, 38 * c.s, 0, 7); ctx.arc(x + 75 * c.s, y, 28 * c.s, 0, 7); ctx.fill();
    }
    // far hills
    hills(wx * 0.15, "#e88bb8", GROUND - 170 * S, 120 * S, 0.004);
    // buildings / palace silhouettes
    const bw = 140, off = -((wx * 0.3) % (bw * 10));
    for (let i = 0; i < 20; i++) {
      const x = off + i * bw, r = decoSeed[i % 60], h = (90 + r * 140) * S, y = GROUND - 60 * S - h;
      ctx.fillStyle = i % 2 ? "#c95f96" : "#b44f86";
      ctx.fillRect(x, y, bw * 0.7, h);
      ctx.beginPath(); ctx.arc(x + bw * 0.35, y, bw * 0.35, Math.PI, 0); ctx.fill();
      ctx.fillStyle = "rgba(255,230,150,.8)";
      for (let wy = y + 20; wy < GROUND - 80 * S; wy += 30) for (let wxx = x + 14; wxx < x + bw * 0.6; wxx += 26) if (decoSeed[(wy + wxx | 0) % 60] > 0.4) ctx.fillRect(wxx, wy, 10, 14);
    }
    hills(wx * 0.45, "#8fcf8a", GROUND - 40 * S, 60 * S, 0.008);
  }
  // trees & flowers (parallax, close)
  const tw = 260, toff = -((wx * 0.7) % (tw * 12));
  for (let i = 0; i < 14; i++) {
    const x = toff + i * tw + decoSeed[i] * 80, r = decoSeed[i + 20];
    if (r < 0.5) { // tree
      ctx.fillStyle = "#7a4a2a"; ctx.fillRect(x - 6, GROUND - 90 * S, 12, 90 * S);
      ctx.fillStyle = r < 0.25 ? "#ff8fc0" : "#5bbf6a";
      ctx.beginPath(); ctx.arc(x, GROUND - 110 * S, 42 * S, 0, 7); ctx.arc(x - 30 * S, GROUND - 90 * S, 30 * S, 0, 7); ctx.arc(x + 30 * S, GROUND - 90 * S, 30 * S, 0, 7); ctx.fill();
    } else { // lamp post with heart
      ctx.fillStyle = "#6b2f57"; ctx.fillRect(x - 3, GROUND - 120 * S, 6, 120 * S);
      ctx.fillStyle = "#ff4f8b"; heartPath(x, GROUND - 140 * S, 24 * S); ctx.fill();
    }
  }
}
function hills(off, color, base, amp, f) {
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, GROUND);
  for (let x = 0; x <= W; x += 20) ctx.lineTo(x, base - Math.sin((x + off) * f) * amp * 0.5 - Math.sin((x + off) * f * 2.3) * amp * 0.25);
  ctx.lineTo(W, GROUND); ctx.fill();
}
function drawGround() {
  // ground strip with holes cut out
  const segs = []; let cur = worldX - W;
  const sorted = holes.slice().sort((a, b) => a.wx - b.wx);
  for (const h of sorted) { segs.push([cur, h.wx]); cur = h.wx + h.w; }
  segs.push([cur, worldX + W * 2]);
  for (const [a, b] of segs) {
    const x1 = toScreen(a), x2 = toScreen(b); if (x2 < 0 || x1 > W) continue;
    ctx.fillStyle = "#6a3b8c"; ctx.fillRect(x1, GROUND, x2 - x1, H - GROUND);
    ctx.fillStyle = "#ff7fb0"; ctx.fillRect(x1, GROUND, x2 - x1, 16 * S);
    ctx.fillStyle = "#ffd0e3"; ctx.fillRect(x1, GROUND, x2 - x1, 4 * S);
    // brick pattern
    ctx.fillStyle = "rgba(255,255,255,.08)";
    for (let x = x1 - (((worldX) % 60) + 60) % 60; x < x2; x += 60) if (x > x1) ctx.fillRect(x, GROUND + 22 * S, 2, H);
  }
  // holes: dark pit
  for (const h of holes) { const x = toScreen(h.wx); ctx.fillStyle = "#2a1030"; ctx.fillRect(x, GROUND, h.w, H - GROUND); }
  // little flowers on ground edge
  for (let i = 0; i < 30; i++) {
    const fx = ((i * 97 - worldX) % (W + 100) + W + 100) % (W + 100);
    if (inHole(fx - W * 0.24 + worldX)) continue;
    ctx.fillStyle = ["#fff", "#ffd84d", "#ff4f8b"][i % 3]; ctx.beginPath(); ctx.arc(fx, GROUND + 30 * S + (i % 4) * 14 * S, 4 * S, 0, 7); ctx.fill();
  }
}
function drawObstacle(o) {
  const x = toScreen(o.wx), w = o.w * S, h = o.h * S, y = GROUND - o.y * S - h;
  if (x > W + 100 || x + w < -100) return;
  if (o.type === "crate") {
    ctx.fillStyle = "#b5733d"; ctx.fillRect(x, y, w, h); ctx.strokeStyle = "#6e3f1c"; ctx.lineWidth = 4; ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
    ctx.beginPath(); ctx.moveTo(x + 4, y + 4); ctx.lineTo(x + w - 4, y + h - 4); ctx.moveTo(x + w - 4, y + 4); ctx.lineTo(x + 4, y + h - 4); ctx.stroke();
  } else if (o.type === "spikes") {
    ctx.fillStyle = "#9aa3b5"; const n = Math.round(o.w / 34);
    for (let i = 0; i < n; i++) { ctx.beginPath(); ctx.moveTo(x + i * 34 * S, GROUND); ctx.lineTo(x + (i + 0.5) * 34 * S, y); ctx.lineTo(x + (i + 1) * 34 * S, GROUND); ctx.fill(); }
    ctx.fillStyle = "#e8edf5"; for (let i = 0; i < n; i++) { ctx.beginPath(); ctx.moveTo(x + (i + 0.5) * 34 * S, y); ctx.lineTo(x + (i + 0.62) * 34 * S, GROUND); ctx.lineTo(x + (i + 0.5) * 34 * S, GROUND); ctx.fill(); }
  } else if (o.type === "bar") {
    ctx.fillStyle = "#6b2f57"; ctx.fillRect(x - 6, y, 8, GROUND - y); ctx.fillRect(x + w - 2, y, 8, GROUND - y);
    ctx.fillStyle = "#ff4f8b"; ctx.fillRect(x - 10, y, w + 20, h);
    ctx.fillStyle = "#fff"; for (let i = 0; i < 4; i++) ctx.fillRect(x - 6 + i * (w / 3.2), y + 4, 8, h - 8);
    // but the bar is open underneath: only its top part hurts
  } else if (o.type === "bird") {
    const flap = Math.sin(time * 0.4) * 12 * S;
    ctx.fillStyle = "#5a3e9c"; ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 3, 0, 0, 7); ctx.fill();
    ctx.fillStyle = "#8b6fe0"; ctx.beginPath(); ctx.moveTo(x + w / 2, y + h / 2); ctx.lineTo(x + w * 0.2, y - flap); ctx.lineTo(x + w * 0.7, y + h / 2); ctx.fill();
    ctx.fillStyle = "#ffb03b"; ctx.beginPath(); ctx.moveTo(x, y + h / 2); ctx.lineTo(x - 12, y + h / 2 + 4); ctx.lineTo(x, y + h / 2 + 8); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x + 10, y + h / 2 - 4, 4, 0, 7); ctx.fill();
  } else if (o.type === "roller") {
    ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(-time * 0.2);
    ctx.fillStyle = "#3d3d5c"; ctx.beginPath(); ctx.arc(0, 0, w / 2, 0, 7); ctx.fill();
    ctx.strokeStyle = "#ff4f8b"; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.moveTo(0, -w / 2); ctx.lineTo(0, w / 2); ctx.stroke();
    ctx.restore();
  }
}
function drawGift(g) {
  const x = toScreen(g.wx), bob = Math.sin(time * 0.1) * 8, s = 64 * S, y = GROUND - 70 * S - s + bob;
  if (x > W + 100 || x < -100 || g.taken) return;
  // glow
  const gr = ctx.createRadialGradient(x, y + s / 2, 5, x, y + s / 2, s * 1.4);
  gr.addColorStop(0, "rgba(255,240,150,.8)"); gr.addColorStop(1, "rgba(255,240,150,0)");
  ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y + s / 2, s * 1.4, 0, 7); ctx.fill();
  if (IMG.gift.ok) ctx.drawImage(IMG.gift, x - s / 2, y, s, s);
  else {
    ctx.fillStyle = "#e0245e"; ctx.fillRect(x - s / 2, y + s * 0.3, s, s * 0.7);
    ctx.fillStyle = "#ff4f8b"; ctx.fillRect(x - s / 2 - 5, y + s * 0.2, s + 10, s * 0.2);
    ctx.fillStyle = "#ffd84d"; ctx.fillRect(x - 6, y + s * 0.2, 12, s * 0.8);
    ctx.beginPath(); ctx.ellipse(x - 14, y + s * 0.14, 14, 9, -0.5, 0, 7); ctx.ellipse(x + 14, y + s * 0.14, 14, 9, 0.5, 0, 7); ctx.fill();
  }
  ctx.fillStyle = "#fff"; ctx.font = `700 ${16 * S}px Fredoka`; ctx.textAlign = "center"; ctx.fillText(g.m + " m", x, y - 10);
}
function drawCoin(c) {
  const x = toScreen(c.wx), y = GROUND - c.y * S; if (x < -30 || x > W + 30) return;
  const sx = Math.abs(Math.cos(time * 0.08 + c.wx)) * 12 * S + 3;
  ctx.fillStyle = "#ffcf33"; ctx.beginPath(); ctx.ellipse(x, y, sx, 13 * S, 0, 0, 7); ctx.fill();
  ctx.fillStyle = "#fff3a8"; ctx.beginPath(); ctx.ellipse(x - sx * 0.3, y - 3, sx * 0.3, 5 * S, 0, 0, 7); ctx.fill();
}
/* Characters: body drawn in code, face = your PNG (cropped to a circle). */
function drawCharacter(img, x, footY, opts) {
  const sc = S * (opts.scale || 1), sliding = opts.sliding, run = opts.run;
  const bodyH = (sliding ? 50 : 82) * sc, headR = 34 * sc;
  const legSwing = run ? Math.sin(time * 0.35) * 14 * sc : 0;
  ctx.save();
  // shadow
  ctx.fillStyle = "rgba(0,0,0,.2)"; ctx.beginPath(); ctx.ellipse(x, GROUND + 4, 34 * sc, 8 * sc, 0, 0, 7); ctx.fill();
  // legs
  ctx.strokeStyle = opts.leg; ctx.lineWidth = 10 * sc; ctx.lineCap = "round";
  if (!sliding) { ctx.beginPath(); ctx.moveTo(x - 8 * sc, footY - 30 * sc); ctx.lineTo(x - 8 * sc + legSwing, footY); ctx.moveTo(x + 8 * sc, footY - 30 * sc); ctx.lineTo(x + 8 * sc - legSwing, footY); ctx.stroke(); }
  // body (dress / sherwani)
  const top = footY - bodyH - (sliding ? 0 : 0);
  const g = ctx.createLinearGradient(x, top, x, footY);
  g.addColorStop(0, opts.c1); g.addColorStop(1, opts.c2); ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(x - 20 * sc, top); ctx.lineTo(x + 20 * sc, top);
  ctx.lineTo(x + (opts.dress ? 38 : 24) * sc, footY - (sliding ? 0 : 22 * sc)); ctx.lineTo(x - (opts.dress ? 38 : 24) * sc, footY - (sliding ? 0 : 22 * sc)); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ffd84d"; ctx.fillRect(x - 30 * sc, footY - (sliding ? 8 : 30) * sc, 60 * sc, 4 * sc); // gold trim
  // arms
  ctx.strokeStyle = opts.c1; ctx.lineWidth = 9 * sc;
  ctx.beginPath(); ctx.moveTo(x - 18 * sc, top + 10 * sc); ctx.lineTo(x - 26 * sc - legSwing * 0.6, top + 40 * sc);
  ctx.moveTo(x + 18 * sc, top + 10 * sc); ctx.lineTo(x + 26 * sc + legSwing * 0.6, top + 40 * sc); ctx.stroke();
  // head = photo
  const hx = x, hy = top - headR + 6 * sc;
  ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(hx, hy, headR + 4 * sc, 0, 7); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(hx, hy, headR, 0, 7); ctx.clip();
  ctx.fillStyle = "#ffe0ec"; ctx.fillRect(hx - headR, hy - headR, headR * 2, headR * 2);
  if (img.ok) { const iw = img.width, ih = img.height, side = Math.min(iw, ih) * 0.72; ctx.drawImage(img, (iw - side) / 2, 0, side, side, hx - headR, hy - headR, headR * 2, headR * 2); }
  ctx.restore();
  ctx.strokeStyle = opts.ring; ctx.lineWidth = 3 * sc; ctx.beginPath(); ctx.arc(hx, hy, headR + 3 * sc, 0, 7); ctx.stroke();
  if (opts.label) { ctx.fillStyle = "#fff"; ctx.font = `700 ${14 * sc}px Fredoka`; ctx.textAlign = "center"; ctx.strokeStyle = "rgba(90,10,50,.7)"; ctx.lineWidth = 4; ctx.strokeText(opts.label, hx, hy - headR - 10 * sc); ctx.fillText(opts.label, hx, hy - headR - 10 * sc); }
  ctx.restore();
}
const KHADIJA_STYLE = { c1: "#e0245e", c2: "#9c0f3f", leg: "#7a0d33", ring: "#ffd84d", dress: true };
const SHAYAN_STYLE = { c1: "#f6ecd6", c2: "#d9c79e", leg: "#e8dcc0", ring: "#ff4f8b", dress: false };
function drawCelebration() {
  if (!celebrate) return;
  const t = celebrate.t, px = screenX();
  const comeIn = Math.min(1, t / 0.3), leave = t > celebrate.dur ? Math.max(0, 1 - (t - celebrate.dur) / 0.4) : 1;
  const sx = px + 230 * S + (1 - comeIn) * 300;
  ctx.globalAlpha = leave;
  drawCharacter(IMG.companion, sx, GROUND, { ...SHAYAN_STYLE, scale: 1.25, run: false, label: NAMES.companion });
  // big heart in the middle between both
  const mx = (px + sx) / 2, my = GROUND - 210 * S;
  const pulse = 1 + Math.sin(t * 14) * 0.08, size = 130 * S * Math.min(1, t / 0.25) * pulse;
  ctx.save(); ctx.shadowColor = "#ff4f8b"; ctx.shadowBlur = 40;
  const hg = ctx.createLinearGradient(mx, my - size / 2, mx, my + size / 2);
  hg.addColorStop(0, "#ff7fb0"); hg.addColorStop(1, "#d6124f"); ctx.fillStyle = hg;
  heartPath(mx, my - size / 2, size); ctx.fill(); ctx.restore();
  ctx.fillStyle = "rgba(255,255,255,.6)"; ctx.beginPath(); ctx.ellipse(mx - size * 0.2, my - size * 0.2, size * 0.08, size * 0.12, -0.6, 0, 7); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = `700 ${18 * S}px Fredoka`; ctx.textAlign = "center"; ctx.fillText(`${celebrate.m} m`, mx, my + size * 0.05);
  ctx.globalAlpha = 1;
}
function render() {
  ctx.clearRect(0, 0, W, H);
  drawBackground();
  if (state === "start") { drawGroundSimple(); return; }
  drawGround();
  coins.forEach(drawCoin);
  gifts.forEach(drawGift);
  obstacles.forEach(drawObstacle);
  drawCharacter(IMG.player, screenX(), player.y, { ...KHADIJA_STYLE, scale: 1.3, sliding: player.slide > 0, run: player.onGround, label: NAMES.player });
  drawCelebration();
  for (const p of particles) { ctx.globalAlpha = Math.max(0, Math.min(1, p.life)); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); }
  for (const h of hearts) { ctx.globalAlpha = Math.max(0, h.life); ctx.fillStyle = `hsl(${h.hue},90%,62%)`; heartPath(h.x, h.y, h.s); ctx.fill(); }
  ctx.globalAlpha = 1;
}
function drawGroundSimple() { ctx.fillStyle = "#6a3b8c"; ctx.fillRect(0, GROUND, W, H); ctx.fillStyle = "#ff7fb0"; ctx.fillRect(0, GROUND, W, 16 * S); }

/* ---------- main loop ---------- */
function loop(t) {
  const dt = Math.min(3, (t - lastT) / 16.667 || 1); lastT = t;
  if (state === "play") update(dt);
  else if (state === "start") time += dt;
  render();
  requestAnimationFrame(loop);
}
reset();
requestAnimationFrame(loop);
