(() => {
  "use strict";

  // ---------- Stałe i pomocnicze ----------
  const $ = s => document.querySelector(s);
  const canvas = $("#game"), ctx = canvas.getContext("2d"), shell = $("#shell");
  const CELL = 400, ROAD = 130, COLS = 9, ROWS = 6, LANE = 24;
  const W = COLS * CELL + ROAD, H = ROWS * CELL + ROAD;
  const GOAL = 50, SAVE_KEY = "neon-vice-save", BEST_KEY = "neon-vice-best";
  const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const calmMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isTouch = matchMedia("(pointer: coarse)").matches;
  if (isTouch) shell.classList.add("is-touch");

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = list => list[Math.random() * list.length | 0];
  const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  const money = v => `$ ${Math.round(v).toLocaleString("pl-PL")}`;
  const clock = s => `${s / 60 | 0}:${String(s % 60 | 0).padStart(2, "0")}`;
  const roadPos = i => ROAD / 2 + i * CELL;
  const nodeOf = p => ({ i: clamp(Math.round((p.x - ROAD / 2) / CELL), 0, COLS), j: clamp(Math.round((p.y - ROAD / 2) / CELL), 0, ROWS) });
  const nodePoint = n => ({ x: roadPos(n.i), y: roadPos(n.j) });
  const store = {
    get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* tryb prywatny */ } },
    del(key) { try { localStorage.removeItem(key); } catch { /* tryb prywatny */ } }
  };

  // ---------- Stan gry ----------
  const UPGRADES = [
    { id: "engine", name: "Silnik", text: "przyspieszenie i prędkość", price: 900 },
    { id: "armor", name: "Pancerz", text: "mniejsze obrażenia", price: 800 },
    { id: "handling", name: "Prowadzenie", text: "przyczepność i skręcanie", price: 1100 },
    { id: "brakes", name: "Hamulce", text: "krótsza droga hamowania", price: 750 },
    { id: "nitro", name: "Nitro", text: "wolniejsze zużycie", price: 700 }
  ];
  const PAINTS = ["#f14e70", "#f9c546", "#3ee5af", "#55c8ff", "#a77bff", "#f4f1e6"];
  const TRAFFIC_PAINTS = ["#7d8ba6", "#c9ced9", "#b8683f", "#3f7f76", "#8b4a6b", "#d6b36a", "#4d6fb3"];
  const newLevels = () => ({ engine: 1, armor: 1, handling: 1, brakes: 1, nitro: 1 });
  const game = { state: "menu", cash: 2450, count: 0, combo: 0, wanted: 0, wave: 0, evade: 0, seen: false, bust: 0, time: 0, wide: false, levels: newLevels(), paint: PAINTS[0] };
  const makeCar = (x, y, a, color) => ({ x, y, a, vx: 0, vy: 0, color });
  const car = makeCar(roadPos(2) + LANE, roadPos(2) - 200, -Math.PI / 2, PAINTS[0]);
  Object.assign(car, { health: 100, nitro: 100, slip: 0, hitCooldown: 0, boosting: false });
  const player = { x: car.x, y: car.y, a: 0, inCar: true };
  let started = false, target = null, spawnTimer = 0, towCooldown = 0, shake = 0, toastTimer = 0, now = 0;
  const keys = new Set();
  const cops = [], traffic = [], people = [], props = [], particles = [], texts = [], skids = [];
  const focus = () => player.inCar ? car : player;
  const speedOf = c => Math.hypot(c.vx || 0, c.vy || 0);

  // ---------- Miasto ----------
  let blocks = [], buildings = [], palms = [];
  const WALLS = ["#2d3650", "#354160", "#4a3b59", "#243c52", "#553e55"];
  const NEON = [["MOTEL", "#ff5a83"], ["PALM CLUB", "#3ee5af"], ["ARCADE", "#55c8ff"], ["KEBAB 24H", "#f9c546"], ["LOMBARD", "#ff8a4d"], ["KASYNO", "#ff5a83"], ["VIDEO", "#a77bff"], ["PIZZA", "#3ee5af"], ["SOLARIUM", "#f9c546"], ["TAXI", "#55c8ff"]];
  const seeded = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  // Stały seed: układ miasta jest zawsze ten sam, więc da się go nauczyć.
  function buildCity() {
    const rnd = seeded(1986), inset = game.wide ? 30 : 0;
    blocks = []; buildings = []; palms = [];
    let sign = 0;
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
      const size = CELL - ROAD - inset * 2;
      const b = { x: ROAD + i * CELL + inset, y: ROAD + j * CELL + inset, s: size, park: rnd() < .15 };
      blocks.push(b);
      if (b.park) {
        for (let k = 0; k < 9; k++) palms.push({ x: b.x + 35 + rnd() * (size - 70), y: b.y + 35 + rnd() * (size - 70), r: 20 + rnd() * 12, a: rnd() * 6 });
        continue;
      }
      const lot = size - 52, x0 = b.x + 26, y0 = b.y + 26, gap = 12, half = (lot - gap) / 2, form = rnd() * 4 | 0;
      const parts = form === 0 ? [[0, 0, lot, lot]]
        : form === 1 ? [[0, 0, half, lot], [half + gap, 0, half, lot]]
          : form === 2 ? [[0, 0, lot, half], [0, half + gap, lot, half]]
            : [[0, 0, half, half], [half + gap, 0, half, half], [0, half + gap, half, half], [half + gap, half + gap, half, half]];
      for (const [px, py, w, h] of parts) buildings.push({ x: x0 + px, y: y0 + py, w, h, tall: .1 + rnd() * (form === 3 ? .3 : .2), color: WALLS[rnd() * WALLS.length | 0], seed: rnd() * 1000 | 0, sign: null });
      if (rnd() < .5) buildings[buildings.length - 1].sign = NEON[sign++ % NEON.length];
      for (const [px, py] of [[.3, 0], [.7, 1], [0, .3], [1, .7]]) if (rnd() < .6) palms.push({ x: b.x + 12 + px * (size - 24), y: b.y + 12 + py * (size - 24), r: 17 + rnd() * 7, a: rnd() * 6 });
    }
  }

  function randomRoadPoint(offset = 0) {
    const side = Math.random() < .5 ? -1 : 1, along = rand(.25, .75) * CELL;
    return Math.random() < .5
      ? { x: roadPos(Math.random() * (COLS + 1) | 0) + side * offset, y: roadPos(Math.random() * ROWS | 0) + along, vertical: true }
      : { x: roadPos(Math.random() * COLS | 0) + along, y: roadPos(Math.random() * (ROWS + 1) | 0) + side * offset, vertical: false };
  }

  function placeProps() {
    props.length = 0;
    for (let n = 0; n < 400 && props.length < 46; n++) {
      const type = props.length % 4 === 3 ? "van" : pick(["cone", "barrier", "crate"]);
      const p = randomRoadPoint(49);
      if (dist(p, car) < 130 || props.some(o => dist(o, p) < 90)) continue;
      const w = type === "van" ? 60 : 24, h = type === "van" ? 26 : 16;
      props.push({ ...p, type, gone: 0, w: p.vertical ? h : w, h: p.vertical ? w : h, cx: p.x, cy: p.y });
    }
  }
  const solidVan = o => ({ x: o.x - o.w / 2, y: o.y - o.h / 2, w: o.w, h: o.h });
  let solids = [];
  function rebuildSolids() { solids = [...buildings, ...props.filter(o => o.type === "van").map(solidVan)]; }

  function placePerson(p) {
    Object.assign(p, { block: pick(blocks), t: rand(0, 4), way: Math.random() < .5 ? -1 : 1, speed: rand(14, 26), color: pick(["#ffb677", "#67d8d0", "#ff8fb0", "#e8e3d2"]), gone: 0 });
    walk(p, 0);
  }
  function walk(p, dt) {
    const s = p.block.s - 20;
    p.t = (p.t + p.way * p.speed * dt / s + 4) % 4;
    const side = p.t | 0, f = p.t - side, x = p.block.x + 10, y = p.block.y + 10;
    [p.x, p.y] = side === 0 ? [x + f * s, y] : side === 1 ? [x + s, y + f * s] : side === 2 ? [x + s - f * s, y + s] : [x, y + s - f * s];
  }

  // ---------- Fizyka ----------
  function pushOut(o, r) {
    let impact = 0;
    for (const b of solids) {
      const qx = clamp(o.x, b.x, b.x + b.w), qy = clamp(o.y, b.y, b.y + b.h);
      let nx = o.x - qx, ny = o.y - qy, d = Math.hypot(nx, ny), push;
      if (d >= r) continue;
      if (d > 0) { nx /= d; ny /= d; push = r - d; }
      else {
        const sides = [[o.x - b.x, -1, 0], [b.x + b.w - o.x, 1, 0], [o.y - b.y, 0, -1], [b.y + b.h - o.y, 0, 1]].sort((m, n) => m[0] - n[0]);
        [d, nx, ny] = sides[0]; push = d + r;
      }
      o.x += nx * push; o.y += ny * push;
      impact = Math.max(impact, bounce(o, nx, ny));
    }
    const wall = 16;
    if (o.x < wall) { o.x = wall; impact = Math.max(impact, bounce(o, 1, 0)); }
    if (o.x > W - wall) { o.x = W - wall; impact = Math.max(impact, bounce(o, -1, 0)); }
    if (o.y < wall) { o.y = wall; impact = Math.max(impact, bounce(o, 0, 1)); }
    if (o.y > H - wall) { o.y = H - wall; impact = Math.max(impact, bounce(o, 0, -1)); }
    return impact;
  }
  function bounce(o, nx, ny) {
    const into = -((o.vx || 0) * nx + (o.vy || 0) * ny);
    if (into <= 0) return 0;
    o.vx += nx * into * 1.3; o.vy += ny * into * 1.3;
    return into;
  }
  // Auto zderza się dwoma kołami (przód i tył), dzięki temu rogi nie wchodzą w ściany.
  function collideCar(c) {
    let impact = 0;
    for (const s of [14, -14]) {
      const ox = Math.cos(c.a) * s, oy = Math.sin(c.a) * s;
      const probe = { x: c.x + ox, y: c.y + oy, vx: c.vx, vy: c.vy };
      impact = Math.max(impact, pushOut(probe, 13));
      c.x = probe.x - ox; c.y = probe.y - oy; c.vx = probe.vx; c.vy = probe.vy;
    }
    return impact;
  }
  function drive(c, throttle, steer, hand, o, dt) {
    const fx = Math.cos(c.a), fy = Math.sin(c.a);
    let fwd = c.vx * fx + c.vy * fy, lat = -c.vx * fy + c.vy * fx;
    if (throttle > 0) fwd += (fwd < 0 ? o.brake : o.acc * Math.max(0, 1 - fwd / o.max)) * throttle * dt;
    else if (throttle < 0) fwd = fwd > 0 ? Math.max(0, fwd + o.brake * throttle * dt) : Math.max(-130, fwd + o.acc * .7 * throttle * dt);
    else fwd *= Math.exp(-.7 * dt);
    if (fwd > o.max) fwd += (o.max - fwd) * Math.min(1, dt * 1.5);
    if (hand) fwd *= Math.exp(-o.hand * dt);
    lat *= Math.exp(-(hand ? 1.5 : o.grip) * dt);
    c.vx = fx * fwd - fy * lat; c.vy = fy * fwd + fx * lat;
    c.a += steer * o.turn * clamp(fwd / 110, -1, 1) / (1 + Math.abs(fwd) / 900) * (hand ? 1.35 : 1) * dt;
    c.slip = Math.abs(lat); c.fwd = fwd;
    c.x += c.vx * dt; c.y += c.vy * dt;
    return collideCar(c);
  }
  function canSee(a, b) {
    for (const r of buildings) {
      let t0 = 0, t1 = 1, hit = true;
      for (const [p, d, lo, hi] of [[a.x, b.x - a.x, r.x, r.x + r.w], [a.y, b.y - a.y, r.y, r.y + r.h]]) {
        if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) { hit = false; break; } continue; }
        const m = (lo - p) / d, n = (hi - p) / d;
        t0 = Math.max(t0, Math.min(m, n)); t1 = Math.min(t1, Math.max(m, n));
        if (t0 > t1) { hit = false; break; }
      }
      if (hit) return false;
    }
    return true;
  }

  // ---------- Efekty ----------
  function puff(x, y, color, n, power, life = .5, size = 4) {
    for (let k = 0; k < n && particles.length < 260; k++) { const a = rand(0, 6.28), s = rand(.2, 1) * power; particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, color, size: size * rand(.6, 1.3) }); }
  }
  const floatText = (x, y, text, color = "#f9c546") => texts.push({ x, y, text, color, life: 1.4 });
  const jolt = v => { if (!calmMotion) shake = Math.min(14, Math.max(shake, v)); };
  function say(message, time = 3.2) { $("#toast").textContent = message; $("#toast").classList.remove("hidden"); toastTimer = time; }

  // ---------- Dźwięk (wszystko generowane, bez plików) ----------
  const sound = { on: store.get("neon-vice-sound") !== false, ac: null };
  function initSound() {
    if (sound.ac) { sound.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ac = sound.ac = new AC();
    sound.master = ac.createGain(); sound.master.gain.value = sound.on ? .5 : 0; sound.master.connect(ac.destination);
    const loop = (type, cutoff) => {
      const osc = ac.createOscillator(), filter = ac.createBiquadFilter(), gain = ac.createGain();
      osc.type = type; filter.type = "lowpass"; filter.frequency.value = cutoff; gain.gain.value = 0;
      osc.connect(filter).connect(gain).connect(sound.master); osc.start();
      return { osc, filter, gain };
    };
    sound.engine = loop("sawtooth", 380); sound.siren = loop("square", 900);
    const buffer = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), data = buffer.getChannelData(0);
    for (let k = 0; k < data.length; k++) data[k] = Math.random() * 2 - 1;
    sound.noise = buffer;
    const skid = ac.createBufferSource(), band = ac.createBiquadFilter(); sound.skid = ac.createGain(); sound.skid.gain.value = 0;
    skid.buffer = buffer; skid.loop = true; band.type = "bandpass"; band.frequency.value = 1500; band.Q.value = 4;
    skid.connect(band).connect(sound.skid).connect(sound.master); skid.start();
    sound.step = 0; sound.next = ac.currentTime + .1;
  }
  function note(freq, at, len, type, vol, cutoff = 2400) {
    const ac = sound.ac, osc = ac.createOscillator(), filter = ac.createBiquadFilter(), gain = ac.createGain();
    osc.type = type; osc.frequency.value = freq; filter.type = "lowpass"; filter.frequency.value = cutoff;
    gain.gain.setValueAtTime(vol, at); gain.gain.exponentialRampToValueAtTime(.0001, at + len);
    osc.connect(filter).connect(gain).connect(sound.master); osc.start(at); osc.stop(at + len);
  }
  function hiss(at, len, vol, cutoff, type = "highpass") {
    const ac = sound.ac, src = ac.createBufferSource(), filter = ac.createBiquadFilter(), gain = ac.createGain();
    src.buffer = sound.noise; filter.type = type; filter.frequency.value = cutoff;
    gain.gain.setValueAtTime(vol, at); gain.gain.exponentialRampToValueAtTime(.0001, at + len);
    src.connect(filter).connect(gain).connect(sound.master); src.start(at, Math.random() * .4, len);
  }
  const midi = n => 440 * Math.pow(2, (n - 69) / 12);
  const fx = {
    chime() { if (sound.ac) [69, 73, 76, 81].forEach((n, k) => note(midi(n), sound.ac.currentTime + k * .07, .25, "square", .12)); },
    crash(v) { if (sound.ac) hiss(sound.ac.currentTime, .3, clamp(v / 300, .1, .7), 900, "lowpass"); },
    fail() { if (sound.ac) [57, 53, 50, 45].forEach((n, k) => note(midi(n), sound.ac.currentTime + k * .16, .4, "sawtooth", .16)); },
    buy() { if (sound.ac) [76, 83].forEach((n, k) => note(midi(n), sound.ac.currentTime + k * .06, .16, "triangle", .25)); }
  };
  function updateSound() {
    const ac = sound.ac; if (!ac) return;
    const t = ac.currentTime, playing = game.state === "play", v = speedOf(car), driving = playing && player.inCar;
    sound.engine.osc.frequency.setTargetAtTime(48 + (v % 130) * .35 + v * .16, t, .05);
    sound.engine.gain.gain.setTargetAtTime(driving ? .07 + v / 9000 : 0, t, .08);
    sound.skid.gain.setTargetAtTime(driving && car.slip > 70 ? .12 : 0, t, .05);
    const near = cops.reduce((m, c) => Math.min(m, dist(c, focus())), 1e9);
    sound.siren.osc.frequency.setTargetAtTime(Math.sin(now * 5) > 0 ? 760 : 560, t, .03);
    sound.siren.gain.gain.setTargetAtTime(playing && game.wanted && near < 900 ? .035 * (1 - near / 900) : 0, t, .1);
    // Prosta pętla synthwave: bas, arpeggio, perkusja
    if (sound.next < t - .5) sound.next = t + .05;
    while (sound.next < t + .15) {
      const s = sound.step++, root = [45, 41, 48, 43][(s >> 4) & 3], at = sound.next, beat = s & 15;
      if (beat % 2 === 0) note(midi(root - 12 + (beat % 4 === 2 ? 12 : 0)), at, .2, "sawtooth", .11, 420);
      if (s & 32 || game.wanted) note(midi(root + 24 + [0, 7, 12, root === 45 ? 15 : 16][beat & 3]), at, .13, "square", .022, 1800);
      if (beat % 8 === 0) note(52, at, .16, "sine", .4);
      if (beat % 8 === 4) hiss(at, .12, .1, 1800);
      if (game.wanted && beat % 2) hiss(at, .03, .05, 7000);
      sound.next += 60 / (game.wanted ? 118 : 104) / 4;
    }
  }
  function toggleSound() {
    sound.on = !sound.on; store.set("neon-vice-sound", sound.on);
    if (sound.ac) sound.master.gain.setTargetAtTime(sound.on ? .5 : 0, sound.ac.currentTime, .02);
    $("#btn-sound").textContent = `Dźwięk: ${sound.on ? "wł." : "wył."}`;
  }

  // ---------- Przebieg gry ----------
  function save() { const { cash, count, time, wide, levels, paint } = game; store.set(SAVE_KEY, { cash, count, time, wide, levels, paint }); }

  function newTarget() {
    let p, tries = 0;
    do { p = randomRoadPoint(); } while ((dist(p, car) < 650 || dist(p, car) > 2000) && ++tries < 200);
    const limit = (Math.abs(p.x - car.x) + Math.abs(p.y - car.y)) / 165 + 7;
    target = { ...p, limit, left: limit };
  }

  function resetWorld() {
    Object.assign(car, { x: roadPos(2) + LANE, y: roadPos(2) - 200, a: -Math.PI / 2, vx: 0, vy: 0, health: 100, nitro: 100, slip: 0, color: game.paint });
    Object.assign(player, { x: car.x, y: car.y, inCar: true });
    Object.assign(game, { wanted: 0, evade: 0, bust: 0, combo: 0, seen: false });
    for (const list of [cops, traffic, people, particles, texts, skids]) list.length = 0;
    buildCity(); placeProps(); rebuildSolids();
    for (let k = 0; k < 20; k++) { const t = makeCar(0, 0, 0, pick(TRAFFIC_PAINTS)); respawnTraffic(t); traffic.push(t); }
    for (let k = 0; k < 80; k++) { const p = {}; placePerson(p); people.push(p); }
    newTarget(); snapCamera();
  }

  function start(data) {
    Object.assign(game, { cash: 2450, count: 0, time: 0, wide: false, levels: newLevels(), paint: PAINTS[0] }, data);
    game.levels = { ...newLevels(), ...(data && data.levels) };
    game.wave = Math.floor(game.count / 10);
    started = true; resetWorld(); setState("play");
    say(game.count ? `Wracasz z ${game.count} paczkami na koncie.` : "Jedź za żółtą strzałką. Im szybciej dowieziesz, tym większy napiwek.", 5);
  }

  function setState(state) {
    game.state = state; shell.dataset.state = state; keys.clear();
    document.querySelectorAll(".touch .down").forEach(b => b.classList.remove("down"));
    if (document.activeElement) document.activeElement.blur();
    if (state === "garage") renderGarage();
    if (state === "menu" || state === "pause" || state === "over" || state === "win") renderMenu();
  }

  function renderMenu() {
    const saved = store.get(SAVE_KEY), main = $("#btn-main"), fresh = $("#btn-new"), text = $("#menu-text"), title = document.querySelectorAll("#menu h1 span");
    const heads = { menu: ["Neon", "Vice"], pause: ["Pauza", ""], win: ["Miasto", "Twoje"], over: car.health <= 0 ? ["Auto", "skasowane"] : ["Masz", "kajdanki"] }[game.state];
    title[0].textContent = heads[0]; title[1].textContent = heads[1];
    fresh.hidden = game.state === "win" || (game.state === "menu" && !saved);
    if (game.state === "menu") {
      const best = store.get(BEST_KEY);
      main.textContent = saved ? `Kontynuuj (${saved.count}/${GOAL})` : "Graj";
      text.textContent = `Rozwieź ${GOAL} paczek po nocnym mieście. Co dziesiąta ściąga na Ciebie policję.${best ? ` Twój rekord: ${clock(best)}.` : ""}`;
    } else if (game.state === "pause") { main.textContent = "Wróć do gry"; text.textContent = `Paczki: ${game.count}/${GOAL}. Czas: ${clock(game.time)}. Postęp zapisuje się po każdej dostawie.`; }
    else if (game.state === "over") { main.textContent = `Graj dalej (kara ${money(fine())})`; text.textContent = `Dowiozłeś ${game.count} z ${GOAL} paczek. Możesz zapłacić i jechać dalej z tym samym autem albo zacząć od zera.`; }
    else { main.textContent = "Zagraj jeszcze raz"; text.textContent = `Wszystkie ${GOAL} paczek dostarczone w ${clock(game.time)}. Na koncie ${money(game.cash)}. Rekord: ${clock(store.get(BEST_KEY) || game.time)}.`; }
  }
  const fine = () => Math.round(game.cash * .25);

  function mainAction() {
    initSound();
    if (game.state === "menu") start(store.get(SAVE_KEY));
    else if (game.state === "pause") setState("play");
    else if (game.state === "win") start(null);
    else if (game.state === "over") { game.cash -= fine(); save(); resetWorld(); setState("play"); say("Nowa noc, to samo miasto."); }
  }
  let confirmNew = 0;
  function newGame() {
    if (store.get(SAVE_KEY) && performance.now() > confirmNew) {
      confirmNew = performance.now() + 4000; $("#btn-new").textContent = "Na pewno? Skasuje zapis";
      setTimeout(() => { $("#btn-new").textContent = "Nowa gra"; }, 4000); return;
    }
    confirmNew = 0; $("#btn-new").textContent = "Nowa gra"; initSound(); store.del(SAVE_KEY); start(null);
  }

  function lose() { fx.fail(); if (car.health <= 0) { puff(car.x, car.y, "#ff8a4d", 50, 240, 1, 8); jolt(14); } save(); setState("over"); }

  function addWanted(level) {
    if (level > game.wanted) game.wanted = Math.min(5, level);
    game.evade = Math.min(game.evade, -4); spawnTimer = Math.min(spawnTimer, .4);
  }

  function deliver() {
    const late = target.left <= 0, tip = late ? 0 : Math.round(target.left / target.limit * 60) * 10;
    game.combo = late ? 0 : Math.min(5, game.combo + 1);
    game.count++;
    const pay = (game.count % 10 === 0 ? 1800 : 900) + tip + Math.max(0, game.combo - 1) * 100;
    game.cash += pay; car.health = Math.min(100, car.health + 15);
    floatText(target.x, target.y - 30, `+${money(pay)}`); puff(target.x, target.y, "#f9c546", 24, 170, .7); fx.chime();
    if (game.count >= GOAL) {
      const best = store.get(BEST_KEY); if (!best || game.time < best) store.set(BEST_KEY, game.time);
      store.del(SAVE_KEY); setState("win"); return;
    }
    if (game.count % 10 === 0) { game.wave = game.count / 10; addWanted(Math.min(5, 2 + game.wave)); say(`Paczka ${game.count}/${GOAL}. To była gorąca przesyłka, zgub policję!`, 5); }
    else say(late ? "Dowiezione, ale po czasie. Bez napiwku." : `Na czas! Napiwek ${money(tip)}${game.combo > 1 ? `, seria x${game.combo}` : ""}.`);
    newTarget(); save();
  }

  function useKey() {
    if (game.state !== "play") return;
    if (player.inCar) {
      if (speedOf(car) > 60) return say("Najpierw zwolnij.");
      const out = { x: car.x - Math.sin(car.a) * 28, y: car.y + Math.cos(car.a) * 28 };
      car.vx = car.vy = 0; Object.assign(player, out, { inCar: false }); pushOut(player, 8);
      return say("Na piechotę. E przy dowolnym aucie, żeby wsiąść.");
    }
    if (dist(player, car) < 60) { player.inCar = true; return; }
    const ride = traffic.filter(t => dist(t, player) < 62).sort((a, b) => dist(a, player) - dist(b, player))[0];
    if (!ride) return say("Żadnego auta w zasięgu.");
    Object.assign(car, { x: ride.x, y: ride.y, a: ride.a, vx: 0, vy: 0, health: 100, color: ride.color });
    respawnTraffic(ride); player.inCar = true;
    addWanted(game.wanted + 1); say("Auto skradzione. Pełne zdrowie, ale ktoś zadzwonił po policję.");
  }
  function tow() {
    if (game.state !== "play" || !player.inCar) return;
    if (game.wanted) return say("Laweta nie przyjedzie w środku pościgu.");
    if (towCooldown > 0) return say("Laweta dopiero co odjechała.");
    if (game.cash < 100) return say("Laweta kosztuje $ 100.");
    const n = nodePoint(nodeOf(car)); game.cash -= 100; towCooldown = 8;
    Object.assign(car, { x: n.x, y: n.y, vx: 0, vy: 0 }); say("Laweta odstawiła Cię na skrzyżowanie.");
  }

  // ---------- Garaż ----------
  const repairPrice = () => Math.ceil(100 - car.health) * 8;
  function garageRows() {
    const rows = UPGRADES.map(u => { const l = game.levels[u.id]; return { ...u, level: l, cost: u.price * l, done: l >= 4 ? "Maks" : "" }; });
    rows.push({ id: "repair", name: "Naprawa", text: game.wanted ? "niedostępna w trakcie pościgu" : `zdrowie auta: ${Math.ceil(car.health)}%`, cost: repairPrice(), done: repairPrice() <= 0 ? "Sprawne" : game.wanted ? "Pościg" : "" });
    rows.push({ id: "wide", name: "Szersze drogi", text: "mniejsze budynki w całym mieście", cost: 10000, done: game.wide ? "Gotowe" : "" });
    return rows;
  }
  function renderGarage() {
    $("#garage-cash").textContent = money(game.cash);
    $("#upgrades").innerHTML = garageRows().map(r => `<div class="upgrade"><span><b>${r.name}</b><small>${r.text}</small></span><span class="pips">${r.level ? [1, 2, 3, 4].map(n => `<i class="${n <= r.level ? "on" : ""}"></i>`).join("") : ""}</span><button type="button" data-buy="${r.id}" aria-label="${r.name}: ${r.done || money(r.cost)}" ${r.done || game.cash < r.cost ? "disabled" : ""}>${r.done || money(r.cost)}</button></div>`).join("");
    $("#paint").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.paint === car.color));
  }
  function buy(id) {
    const row = garageRows().find(r => r.id === id);
    if (!row || row.done || game.cash < row.cost) return;
    game.cash -= row.cost;
    if (id === "repair") car.health = 100;
    else if (id === "wide") { game.wide = true; buildCity(); rebuildSolids(); people.forEach(placePerson); }
    else game.levels[id]++;
    fx.buy(); save(); renderGarage();
    const again = $(`[data-buy="${id}"]`); if (again && !again.disabled) again.focus();
  }
  function toggleGarage() { if (game.state === "play") setState("garage"); else if (game.state === "garage") setState("play"); }
  const togglePause = () => { if (game.state === "play") setState("pause"); else if (game.state === "pause" || game.state === "garage") setState("play"); };

  // ---------- Ruch uliczny ----------
  function respawnTraffic(t) {
    let n, d, tries = 0;
    do {
      n = { i: Math.random() * (COLS + 1) | 0, j: Math.random() * (ROWS + 1) | 0 }; d = Math.random() * 4 | 0;
      const [dx, dy] = DIRS[d], p = nodePoint(n), f = rand(60, 200);
      t.x = p.x - dx * f - dy * LANE; t.y = p.y - dy * f + dx * LANE;
    } while ((t.x < 20 || t.y < 20 || t.x > W - 20 || t.y > H - 20 || dist(t, focus()) < 500 || traffic.some(o => o !== t && dist(o, t) < 90)) && ++tries < 80);
    Object.assign(t, { node: n, d, a: Math.atan2(DIRS[d][1], DIRS[d][0]), v: 100, vx: 0, vy: 0, stun: 0, wait: 0, ignore: 0, exit: false, color: pick(TRAFFIC_PAINTS) });
  }
  function updateTraffic(t, dt, all) {
    if (t.stun > 0) {
      t.stun -= dt; const k = Math.exp(-2.2 * dt); t.vx *= k; t.vy *= k; t.a += (t.spin || 0) * dt; t.spin = (t.spin || 0) * k; t.v = 0;
      t.x += t.vx * dt; t.y += t.vy * dt; collideCar(t); return;
    }
    const [dx, dy] = DIRS[t.d], p = nodePoint(t.node), along = t.exit ? 48 : -48;
    const goal = { x: p.x - dy * LANE + dx * along, y: p.y + dx * LANE + dy * along };
    if (dist(t, goal) < 24) {
      if (t.exit) { t.node = { i: t.node.i + dx, j: t.node.j + dy }; t.exit = false; }
      else {
        const options = [0, 1, 2, 3].filter(d => d !== (t.d + 2) % 4 && t.node.i + DIRS[d][0] >= 0 && t.node.i + DIRS[d][0] <= COLS && t.node.j + DIRS[d][1] >= 0 && t.node.j + DIRS[d][1] <= ROWS);
        t.d = pick(options); t.exit = true;
      }
    }
    const diff = angDiff(Math.atan2(goal.y - t.y, goal.x - t.x), t.a);
    t.a += clamp(diff * 6, -3.4, 3.4) * dt;
    const cx = Math.cos(t.a), cy = Math.sin(t.a);
    let want = Math.abs(diff) > .4 ? 60 : 125;
    t.ignore -= dt;
    if (t.ignore <= 0) for (const o of all) {
      if (o === t) continue;
      const ax = o.x - t.x, ay = o.y - t.y, ahead = ax * cx + ay * cy;
      if (ahead > 0 && ahead < 78 && Math.abs(-ax * cy + ay * cx) < 20) { want = 0; break; }
    }
    if (!want) { if ((t.wait += dt) > 2.5) { t.wait = 0; t.ignore = 1.5; } } else t.wait = 0;
    t.v += clamp(want - t.v, -420 * dt, 130 * dt);
    t.vx = cx * t.v; t.vy = cy * t.v; t.x += t.vx * dt; t.y += t.vy * dt; collideCar(t);
    if (dist(t, goal) > 700) respawnTraffic(t);
  }

  // ---------- Policja ----------
  function spawnCop() {
    const f = focus(), options = [];
    for (let i = 0; i <= COLS; i++) for (let j = 0; j <= ROWS; j++) { const p = nodePoint({ i, j }), d = dist(p, f); if (d > 620 && d < 1500 && !onScreen(p, 60)) options.push(p); }
    if (!options.length) return;
    const p = pick(options), c = makeCar(p.x, p.y, Math.atan2(f.y - p.y, f.x - p.x), "#e9f2ff");
    Object.assign(c, { hp: 260, nav: null, stuck: 0, reverse: 0, slip: 0, fwd: 0, cool: 0 }); cops.push(c);
  }
  function stepNav(c, goal) {
    const n = c.nav; let di = goal.i - n.i, dj = goal.j - n.j;
    if (!di && !dj) return;
    if (Math.abs(di) >= Math.abs(dj)) n.i += Math.sign(di); else n.j += Math.sign(dj);
  }
  function updateCop(c, dt) {
    const f = focus(), d = dist(c, f), sees = game.wanted > 0 && d < 520 && canSee(c, f);
    if (sees) { game.seen = true; c.nav = null; }
    let goal;
    if (sees) goal = { x: f.x + (player.inCar ? car.vx * .3 : 0), y: f.y + (player.inCar ? car.vy * .3 : 0) };
    else {
      if (!c.nav) c.nav = nodeOf(c);
      if (dist(c, nodePoint(c.nav)) < 60) {
        const end = game.wanted ? nodeOf(f) : (c.leave = c.leave || { i: pick([0, COLS]), j: pick([0, ROWS]) });
        stepNav(c, end);
      }
      goal = nodePoint(c.nav);
    }
    const diff = angDiff(Math.atan2(goal.y - c.y, goal.x - c.x), c.a);
    let steer = clamp(diff * 3, -1, 1), throttle = Math.abs(diff) > .8 && c.fwd > 130 ? -.6 : 1;
    if (sees && !player.inCar && d < 90) throttle = c.fwd > 20 ? -1 : 0;
    if (c.reverse > 0) { c.reverse -= dt; throttle = -1; steer = -steer; }
    else if (speedOf(c) < 22 && d > 60) { if ((c.stuck += dt) > .8) { c.stuck = 0; c.reverse = .8; } } else c.stuck = 0;
    c.cool -= dt;
    drive(c, throttle, steer, false, { acc: 330, max: (game.wanted ? 285 : 150) + game.wave * 16, brake: 520, grip: 6, turn: 3.5, hand: 1 }, dt);
  }

  // ---------- Pętla logiki ----------
  function hurt(amount) { car.health -= amount / (1 + (game.levels.armor - 1) * .45); }

  function crash(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    if (d >= 38) return;
    const nx = dx / d, ny = dy / d, push = (38 - d) / 2;
    a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
    const hit = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (hit <= 0) return;
    const j = hit * .65; a.vx -= nx * j; a.vy -= ny * j; b.vx += nx * j; b.vy += ny * j;
    if (hit < 45) return;
    for (const c of [a, b]) if (c.node) { c.stun = 1.4; c.spin = rand(-3, 3) * hit / 200; }
    if (onScreen(a, 50)) puff(a.x + nx * 19, a.y + ny * 19, "#f9c546", 8, hit * .7, .4, 3);
    const other = a === car ? b : b === car ? a : null;
    if (!other) return;
    fx.crash(hit); jolt(hit / 28);
    if (player.inCar && car.hitCooldown <= 0) { hurt((hit - 30) * (other.hp ? .07 : .05)); car.hitCooldown = .25; }
    if (other.hp) other.hp -= hit * .6;
  }

  function hitPerson(p) {
    p.gone = 3; game.cash += 150; addWanted(Math.min(3, game.wanted + 1));
    floatText(p.x, p.y, "+$ 150"); puff(p.x, p.y, p.color, 8, 90, .4);
  }

  function update(dt) {
    game.time += dt; towCooldown -= dt; car.hitCooldown -= dt;
    const steer = (keys.has("right") ? 1 : 0) - (keys.has("left") ? 1 : 0), throttle = (keys.has("up") ? 1 : 0) - (keys.has("down") ? 1 : 0), lv = game.levels;
    if (player.inCar) {
      car.boosting = keys.has("nitro") && throttle > 0 && car.nitro > 0;
      if (car.boosting) { car.nitro -= 42 / (1 + (lv.nitro - 1) * .4) * dt; if (car.nitro <= 0) { car.nitro = 0; keys.delete("nitro"); } }
      else car.nitro = Math.min(100, car.nitro + (5 + (car.slip > 70 ? 16 : 0)) * dt);
      const boost = car.boosting ? 1.4 : 1, hand = keys.has("hand");
      const impact = drive(car, throttle, steer, hand, { acc: (300 + lv.engine * 40) * boost, max: (290 + lv.engine * 32) * boost, brake: 380 + lv.brakes * 110, hand: .5 + lv.brakes * .25, grip: 4.5 + lv.handling * 1.1, turn: 3 + lv.handling * .18 }, dt);
      if (impact > 90) { fx.crash(impact); jolt(impact / 28); puff(car.x + Math.cos(car.a) * 24, car.y + Math.sin(car.a) * 24, "#f9c546", 10, impact * .6, .4, 3); if (car.hitCooldown <= 0) { hurt((impact - 70) * .08); car.hitCooldown = .3; } }
      Object.assign(player, { x: car.x, y: car.y });
      if (car.slip > 55) {
        for (const s of [-9, 9]) { const x = car.x - Math.cos(car.a) * 17 - Math.sin(car.a) * s, y = car.y - Math.sin(car.a) * 17 + Math.cos(car.a) * s, px = car["sk" + s]; if (px && dist(px, { x, y }) < 40) skids.push({ x, y, px: px.x, py: px.y, life: 7 }); car["sk" + s] = { x, y }; }
        if (Math.random() < dt * 25) puff(car.x - Math.cos(car.a) * 20, car.y - Math.sin(car.a) * 20, "#8c96ab", 1, 20, .6, 9);
        if (skids.length > 500) skids.splice(0, skids.length - 500);
      } else car["sk-9"] = car.sk9 = null;
      if (car.boosting) puff(car.x - Math.cos(car.a) * 28, car.y - Math.sin(car.a) * 28, "#55c8ff", 1, 40, .25, 6);
      if (car.health < 35 && Math.random() < dt * 14) puff(car.x + Math.cos(car.a) * 18, car.y + Math.sin(car.a) * 18, "#59606f", 1, 25, 1, 10);
      const v = speedOf(car);
      for (const p of people) if (p.gone <= 0 && v > 90 && dist(car, p) < 25) hitPerson(p);
      for (const o of props) if (o.type !== "van" && o.gone <= 0 && dist(car, o) < 27) { o.gone = 14; o.vx = car.vx * .9; o.vy = car.vy * .9; o.spin = rand(-9, 9); o.a = 0; car.vx *= .86; car.vy *= .86; hurt(2); fx.crash(70); puff(o.x, o.y, "#ff8a4d", 6, 100, .4, 3); }
      if (dist(car, target) < 58) { deliver(); if (game.state !== "play") return; }
    } else {
      const len = Math.hypot(steer, throttle) || 1, s = steer || throttle ? 150 : 0;
      if (s) player.a = Math.atan2(-throttle, steer);
      player.x += steer / len * s * dt; player.y -= throttle / len * s * dt; player.vx = player.vy = 0; pushOut(player, 8);
      car.vx *= Math.exp(-3 * dt); car.vy *= Math.exp(-3 * dt); car.x += car.vx * dt; car.y += car.vy * dt; collideCar(car); car.slip = 0; car.boosting = false;
    }
    target.left -= dt;

    for (const o of props) if (o.gone > 0) { o.gone -= dt; o.x += o.vx * dt; o.y += o.vy * dt; o.a += o.spin * dt; const k = Math.exp(-3 * dt); o.vx *= k; o.vy *= k; o.spin *= k; if (o.gone <= 0) { if (onScreen({ x: o.cx, y: o.cy }, 40)) o.gone = 2; else { o.x = o.cx; o.y = o.cy; } } }
    for (const p of people) { if (p.gone > 0) { if ((p.gone -= dt) <= 0) placePerson(p); } else walk(p, dt); }

    const all = [car, ...cops, ...traffic];
    for (const t of traffic) updateTraffic(t, dt, all);
    game.seen = false;
    for (const c of cops) updateCop(c, dt);
    for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) if (Math.abs(all[a].x - all[b].x) < 38 && Math.abs(all[a].y - all[b].y) < 38) crash(all[a], all[b]);

    for (let k = cops.length - 1; k >= 0; k--) {
      const c = cops[k];
      if (c.hp <= 0) { puff(c.x, c.y, "#ff8a4d", 36, 220, .8, 8); fx.crash(300); jolt(9); game.cash += 250; floatText(c.x, c.y, "+$ 250"); cops.splice(k, 1); spawnTimer = 3; addWanted(Math.max(1, game.wanted)); }
      else if (!game.wanted && !onScreen(c, 80)) cops.splice(k, 1);
    }
    if (game.wanted) {
      if ((spawnTimer -= dt) <= 0 && cops.length < game.wanted) { spawnCop(); spawnTimer = 1.2; }
      game.evade = game.seen ? Math.min(0, game.evade + dt) : game.evade + dt;
      if (game.evade > 5 + game.wanted) { game.wanted = 0; game.evade = 0; say("Zgubiłeś ich. Czysto."); }
      const caught = cops.some(c => dist(c, focus()) < (player.inCar ? 70 : 85)) && (!player.inCar || speedOf(car) < 35);
      game.bust = clamp(game.bust + (caught ? dt : -dt * 2), 0, 2);
      if (game.bust >= 2) return lose();
    } else game.bust = 0;
    if (car.health <= 0 && player.inCar) { car.health = 0; return lose(); }
  }

  function updateEffects(dt) {
    for (const p of particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; const k = Math.exp(-3 * dt); p.vx *= k; p.vy *= k; }
    for (const t of texts) { t.life -= dt; t.y -= 32 * dt; }
    for (const s of skids) s.life -= dt;
    for (const list of [particles, texts, skids]) for (let k = list.length - 1; k >= 0; k--) if (list[k].life <= 0) list.splice(k, 1);
    shake *= Math.exp(-7 * dt);
    if ((toastTimer -= dt) <= 0) $("#toast").classList.add("hidden");
  }

  // ---------- Kamera ----------
  const cam = { x: car.x, y: car.y, zoom: 1 };
  let vw = 0, vh = 0, dpr = 1;
  const baseZoom = () => clamp(Math.min(vw, vh) / 760, .62, 1.7);
  function resize() { vw = innerWidth; vh = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2); canvas.width = vw * dpr; canvas.height = vh * dpr; }
  function limitCamera() {
    const mx = vw / 2 / cam.zoom, my = vh / 2 / cam.zoom, pad = 50;
    cam.x = mx * 2 > W + pad * 2 ? W / 2 : clamp(cam.x, mx - pad, W - mx + pad);
    cam.y = my * 2 > H + pad * 2 ? H / 2 : clamp(cam.y, my - pad, H - my + pad);
  }
  function snapCamera() { cam.x = car.x; cam.y = car.y; cam.zoom = baseZoom(); limitCamera(); }
  function updateCamera(dt) {
    if (game.state === "menu") { cam.zoom = baseZoom(); cam.x = W / 2 + Math.cos(now * .05) * 900; cam.y = H / 2 + Math.sin(now * .07) * 500; limitCamera(); return; }
    const f = focus(), v = player.inCar ? speedOf(car) : 0, k = 1 - Math.exp(-5 * dt);
    cam.zoom += (baseZoom() * (player.inCar ? 1.08 - v / 1700 : 1.35) - cam.zoom) * (1 - Math.exp(-2 * dt));
    cam.x += (f.x + (player.inCar ? car.vx * .3 : 0) - cam.x) * k; cam.y += (f.y + (player.inCar ? car.vy * .3 : 0) - cam.y) * k; limitCamera();
  }
  const onScreen = (p, m) => Math.abs(p.x - cam.x) < vw / 2 / cam.zoom + m && Math.abs(p.y - cam.y) < vh / 2 / cam.zoom + m;

  // ---------- Grafiki przygotowane raz ----------
  const cache = new Map();
  function sprite(key, w, h, paint) {
    if (!cache.has(key)) { const c = document.createElement("canvas"); c.width = w; c.height = h; paint(c.getContext("2d")); cache.set(key, c); }
    return cache.get(key);
  }
  const glow = color => sprite("glow" + color, 128, 128, g => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, color); r.addColorStop(.35, color + "66"); r.addColorStop(1, color + "00"); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
  function drawGlow(x, y, r, color, alpha) { ctx.globalAlpha = alpha; ctx.drawImage(glow(color), x - r, y - r, r * 2, r * 2); ctx.globalAlpha = 1; }
  const beam = () => sprite("beam", 260, 200, g => { const r = g.createRadialGradient(0, 100, 5, 0, 100, 250); r.addColorStop(0, "#fff3c4aa"); r.addColorStop(1, "#fff3c400"); g.fillStyle = r; g.beginPath(); g.moveTo(0, 92); g.lineTo(260, 20); g.lineTo(260, 180); g.lineTo(0, 108); g.fill(); });
  const signSprite = ([text, color]) => sprite("sign" + text, 420, 110, g => { g.font = "800 62px 'Barlow Condensed', 'Arial Narrow', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.shadowColor = color; g.shadowBlur = 26; g.fillStyle = color; g.fillText(text, 210, 56); g.fillText(text, 210, 56); g.shadowBlur = 0; g.fillStyle = "#ffffffb0"; g.fillText(text, 210, 56); });
  const carSprite = (color, police) => sprite("car" + color + police, 240, 128, g => {
    const box = (x, y, w, h, r, fill) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
    g.scale(4, 4); g.translate(30, 16);
    for (const x of [-19, 10]) for (const y of [-13.5, 9.5]) box(x, y, 9, 4, 1.5, "#05070c");
    box(-27, -12, 54, 24, [7, 9, 9, 7], color);
    box(-27, -12, 54, 24, [7, 9, 9, 7], "#00000022"); box(-25, -10, 50, 20, 6, color);
    if (police) { box(-27, -12, 15, 24, 6, "#1a2334"); box(12, -12, 15, 24, 7, "#1a2334"); }
    g.fillStyle = "#121b2b"; g.beginPath(); g.moveTo(11, -9); g.quadraticCurveTo(14, 0, 11, 9); g.lineTo(4, 7); g.lineTo(4, -7); g.fill();
    g.beginPath(); g.moveTo(-17, -8); g.lineTo(-11, -7); g.lineTo(-11, 7); g.lineTo(-17, 8); g.fill();
    g.fillRect(-10, -10, 13, 1.8); g.fillRect(-10, 8.2, 13, 1.8);
    box(-10, -7, 13, 14, 2, police ? "#f4f8ff" : color); box(-10, -7, 13, 14, 2, "#ffffff1c");
    if (!police) { g.fillStyle = "#ffffff30"; g.fillRect(14, -3, 11, 1.6); g.fillRect(14, 1.6, 11, 1.6); }
    box(24, -10, 3, 5, 1, "#fff6d6"); box(24, 5, 3, 5, 1, "#fff6d6"); box(-27, -10, 2.5, 5, 1, "#ff3b5f"); box(-27, 5, 2.5, 5, 1, "#ff3b5f");
  });

  // ---------- Rysowanie ----------
  function drawGround() {
    ctx.fillStyle = "#222a40"; ctx.fillRect(0, 0, W, H);
    const half = game.wide ? 95 : 65;
    ctx.strokeStyle = "#f9c5464d"; ctx.lineWidth = 2; ctx.setLineDash([18, 16]); ctx.beginPath();
    for (let i = 0; i <= COLS; i++) for (let j = 0; j < ROWS; j++) if (onScreen({ x: roadPos(i), y: roadPos(j) + 200 }, 220)) { ctx.moveTo(roadPos(i), roadPos(j) + half + 24); ctx.lineTo(roadPos(i), roadPos(j + 1) - half - 24); }
    for (let j = 0; j <= ROWS; j++) for (let i = 0; i < COLS; i++) if (onScreen({ x: roadPos(i) + 200, y: roadPos(j) }, 220)) { ctx.moveTo(roadPos(i) + half + 24, roadPos(j)); ctx.lineTo(roadPos(i + 1) - half - 24, roadPos(j)); }
    ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = "#c9d3e82e";
    for (let i = 0; i <= COLS; i++) for (let j = 0; j <= ROWS; j++) {
      const x = roadPos(i), y = roadPos(j); if (!onScreen({ x, y }, 140)) continue;
      for (let s = -54; s <= 46; s += 14) {
        if (i < COLS) ctx.fillRect(x + half + 4, y + s, 14, 7); if (i > 0) ctx.fillRect(x - half - 18, y + s, 14, 7);
        if (j < ROWS) ctx.fillRect(x + s, y + half + 4, 7, 14); if (j > 0) ctx.fillRect(x + s, y - half - 18, 7, 14);
      }
    }
    for (const b of blocks) {
      if (!onScreen({ x: b.x + b.s / 2, y: b.y + b.s / 2 }, b.s / 2 + 10)) continue;
      ctx.fillStyle = "#3b435a"; ctx.beginPath(); ctx.roundRect(b.x, b.y, b.s, b.s, 16); ctx.fill();
      ctx.fillStyle = b.park ? "#1c3f3a" : "#20263a"; ctx.beginPath(); ctx.roundRect(b.x + 20, b.y + 20, b.s - 40, b.s - 40, 6); ctx.fill();
    }
    ctx.strokeStyle = "#ff5a83"; ctx.lineWidth = 5; ctx.strokeRect(-3, -3, W + 6, H + 6);
  }

  function drawProps() {
    for (const o of props) {
      if (!onScreen(o, 50)) continue;
      ctx.save(); ctx.translate(o.x, o.y); if (o.gone > 0) { ctx.rotate(o.a); ctx.globalAlpha = clamp(o.gone / 2, 0, 1); }
      const w = o.w, h = o.h; ctx.fillStyle = "#0007"; ctx.fillRect(-w / 2 + 3, -h / 2 + 4, w, h);
      if (o.type === "van") { if (o.vertical) ctx.rotate(Math.PI / 2); ctx.fillStyle = "#3b7fa6"; ctx.beginPath(); ctx.roundRect(-30, -13, 60, 26, 4); ctx.fill(); ctx.fillStyle = "#2f6687"; ctx.fillRect(-26, -10, 36, 20); ctx.fillStyle = "#121b2b"; ctx.fillRect(16, -10, 6, 20); }
      else if (o.type === "cone") { ctx.fillStyle = "#ff8a4d"; ctx.beginPath(); ctx.arc(0, 0, 9, 0, 7); ctx.fill(); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 0, 5.5, 0, 7); ctx.fill(); ctx.fillStyle = "#ff8a4d"; ctx.beginPath(); ctx.arc(0, 0, 3, 0, 7); ctx.fill(); }
      else if (o.type === "barrier") { ctx.fillStyle = "#e85e55"; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.fillStyle = "#fff"; if (w > h) { ctx.fillRect(-6, -h / 2, 5, h); ctx.fillRect(4, -h / 2, 5, h); } else { ctx.fillRect(-w / 2, -6, w, 5); ctx.fillRect(-w / 2, 4, w, 5); } }
      else { ctx.fillStyle = "#9a6b3f"; ctx.fillRect(-10, -10, 20, 20); ctx.strokeStyle = "#5f3f22"; ctx.lineWidth = 2; ctx.strokeRect(-9, -9, 18, 18); ctx.beginPath(); ctx.moveTo(-9, -9); ctx.lineTo(9, 9); ctx.stroke(); }
      ctx.restore();
    }
  }

  function drawCar(c, police) {
    if (!onScreen(c, 40)) return;
    ctx.save(); ctx.translate(c.x, c.y);
    ctx.save(); ctx.translate(4, 6); ctx.rotate(c.a); ctx.fillStyle = "#0008"; ctx.beginPath(); ctx.roundRect(-27, -12, 54, 24, 7); ctx.fill(); ctx.restore();
    ctx.rotate(c.a); ctx.drawImage(carSprite(c.color, police), -30, -16, 60, 32);
    if (police) { const f = Math.sin(now * 14) > 0; ctx.fillStyle = f ? "#ff4e67" : "#5a1d2a"; ctx.fillRect(-5, -7, 4, 6); ctx.fillStyle = f ? "#1d3a5a" : "#55c8ff"; ctx.fillRect(-5, 1, 4, 6); }
    ctx.restore();
  }
  function drawPerson(x, y, a, shirt, big) {
    const s = big ? 1.25 : 1; ctx.fillStyle = "#0007"; ctx.beginPath(); ctx.ellipse(x + 2, y + 3, 7 * s, 5 * s, 0, 0, 7); ctx.fill();
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(s, s); ctx.fillStyle = "#e8b48a"; ctx.fillRect(0, -8.5, 6, 3); ctx.fillRect(0, 5.5, 6, 3); ctx.fillStyle = shirt; ctx.beginPath(); ctx.roundRect(-4, -8.5, 8, 17, 4); ctx.fill(); ctx.fillStyle = "#3a2620"; ctx.beginPath(); ctx.arc(0, 0, 4, 0, 7); ctx.fill(); ctx.restore();
  }

  // Pseudo 3D: dachy odchylają się od gracza, więc budynek nigdy go nie zasłania.
  function drawBuildings(eye) {
    const list = buildings.filter(b => onScreen({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, 190))
      .map(b => ({ b, d: Math.hypot(clamp(eye.x, b.x, b.x + b.w) - eye.x, clamp(eye.y, b.y, b.y + b.h) - eye.y) })).sort((m, n) => n.d - m.d);
    for (const { b } of list) {
      const k = 1 + b.tall, px = x => eye.x + (x - eye.x) * k, py = y => eye.y + (y - eye.y) * k;
      const x1 = b.x, y1 = b.y, x2 = b.x + b.w, y2 = b.y + b.h, X1 = px(x1), Y1 = py(y1), X2 = px(x2), Y2 = py(y2);
      const walls = [];
      if (eye.x < x1) walls.push([x1, y1, x1, y2, .28]); if (eye.x > x2) walls.push([x2, y1, x2, y2, .4]);
      if (eye.y < y1) walls.push([x1, y1, x2, y1, .52]); if (eye.y > y2) walls.push([x1, y2, x2, y2, .18]);
      for (const [ax, ay, bx, by, shade] of walls) {
        const quad = () => { ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(px(bx), py(by)); ctx.lineTo(px(ax), py(ay)); ctx.closePath(); ctx.fill(); };
        ctx.fillStyle = b.color; quad(); ctx.fillStyle = `rgba(4,6,14,${shade})`; quad();
        const cols = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay) / 24)), floors = Math.max(2, Math.round(b.tall * 18));
        const at = (u, v) => { const x = ax + (bx - ax) * u, y = ay + (by - ay) * u, z = 1 + b.tall * v; return [eye.x + (x - eye.x) * z, eye.y + (y - eye.y) * z]; };
        ctx.fillStyle = "#ffd98ab8"; ctx.beginPath();
        for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) {
          if ((b.seed + f * 7 + c * 13 + (shade * 50 | 0) * 3) % 5 > 1) continue;
          const u1 = (c + .25) / cols, u2 = (c + .75) / cols, v1 = (f + .3) / floors, v2 = (f + .75) / floors;
          ctx.moveTo(...at(u1, v1)); ctx.lineTo(...at(u2, v1)); ctx.lineTo(...at(u2, v2)); ctx.lineTo(...at(u1, v2)); ctx.closePath();
        }
        ctx.fill();
      }
      const w = X2 - X1, h = Y2 - Y1;
      ctx.fillStyle = b.color; ctx.fillRect(X1, Y1, w, h);
      ctx.strokeStyle = b.sign ? b.sign[1] : "#ffffff24"; ctx.lineWidth = b.sign ? 3 : 2; ctx.strokeRect(X1 + 5, Y1 + 5, w - 10, h - 10);
      ctx.fillStyle = "#0000002e"; ctx.fillRect(X1 + w * .16, Y1 + h * .16, w * .2, h * .16); ctx.fillRect(X1 + w * .62, Y1 + h * .7, w * .24, h * .14);
      ctx.fillStyle = "#ffffff14"; ctx.fillRect(X1 + w * .16, Y1 + h * .16, w * .2, 3); ctx.fillRect(X1 + w * .62, Y1 + h * .7, w * .24, 3);
      if (b.sign) { const sw = Math.min(w * 1.25, h * 3, 260), sh = sw * 110 / 420; ctx.globalAlpha = Math.sin(now * 3 + b.seed) > -.985 ? 1 : .35; ctx.drawImage(signSprite(b.sign), X1 + w / 2 - sw / 2, Y1 + h / 2 - sh / 2, sw, sh); ctx.globalAlpha = 1; }
    }
  }

  function drawPalms(eye) {
    for (const p of palms) {
      if (!onScreen(p, 60)) continue;
      const x = eye.x + (p.x - eye.x) * 1.07, y = eye.y + (p.y - eye.y) * 1.07, sway = Math.sin(now * 1.2 + p.a) * .05;
      ctx.strokeStyle = "#6b4a35"; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(x, y); ctx.stroke();
      ctx.save(); ctx.translate(x, y); ctx.rotate(p.a + sway);
      for (let k = 0; k < 7; k++) { ctx.rotate(Math.PI * 2 / 7); ctx.fillStyle = k % 2 ? "#1f7a5c" : "#2a9470"; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(p.r * .5, -p.r * .34, p.r, 0); ctx.quadraticCurveTo(p.r * .5, p.r * .16, 0, 0); ctx.fill(); }
      ctx.restore();
    }
  }

  function drawLights() {
    ctx.globalCompositeOperation = "lighter";
    for (const b of blocks) for (const [cx, cy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const p = { x: b.x + cx * b.s, y: b.y + cy * b.s }; if (onScreen(p, 100)) { drawGlow(p.x, p.y, 95, "#ffb14d", .22); drawGlow(p.x, p.y, 10, "#ffe2a8", .9); } }
    for (const b of buildings) if (b.sign && onScreen({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, 260)) drawGlow(b.x + b.w / 2, b.y + b.h / 2, 60 + Math.max(b.w, b.h), b.sign[1], .28);
    for (const c of [...(player.inCar ? [car] : []), ...cops, ...traffic]) {
      if (!onScreen(c, 260)) continue;
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.a); ctx.globalAlpha = c === car ? .75 : .45; ctx.drawImage(beam(), 24, -100); ctx.restore(); ctx.globalAlpha = 1;
      drawGlow(c.x - Math.cos(c.a) * 27, c.y - Math.sin(c.a) * 27, c === car && (keys.has("down") || keys.has("hand")) ? 34 : 18, "#ff3b5f", .6);
      if (c === car) drawGlow(c.x, c.y, 62, c.color, .35);
      if (c.hp) drawGlow(c.x, c.y, 85, Math.sin(now * 14) > 0 ? "#ff4e67" : "#55a8ff", .55);
    }
    ctx.globalCompositeOperation = "source-over";
  }

  function drawTarget() {
    const pulse = calmMotion ? 0 : Math.sin(now * 5) * 4;
    ctx.globalCompositeOperation = "lighter"; drawGlow(target.x, target.y, 110, "#f9c546", .4); ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = "#f9c546"; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(target.x, target.y, 46 + pulse, 0, 7); ctx.stroke();
    ctx.fillStyle = "#b98247"; ctx.fillRect(target.x - 13, target.y - 11, 26, 22); ctx.fillStyle = "#ecd3a4"; ctx.fillRect(target.x - 3, target.y - 11, 6, 22);
  }
  function drawArrow(f) {
    if (dist(f, target) < 170) return;
    ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(Math.atan2(target.y - f.y, target.x - f.x)); ctx.translate(70, 0);
    ctx.fillStyle = "#f9c546"; ctx.strokeStyle = "#0d1420"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-8, -12); ctx.lineTo(-2, 0); ctx.lineTo(-8, 12); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
  }

  function drawMinimap() {
    const w = isTouch ? 118 : 210, h = w * H / W, x = isTouch ? 16 : vw - w - 28, y = isTouch ? 118 : vh - h - 26, k = w / W, f = focus();
    ctx.save(); ctx.translate(x, y); ctx.fillStyle = "#0d1420e6"; ctx.beginPath(); ctx.roundRect(-7, -7, w + 14, h + 14, 10); ctx.fill();
    for (const b of blocks) { ctx.fillStyle = b.park ? "#25564e" : "#38435f"; ctx.fillRect(b.x * k, b.y * k, b.s * k, b.s * k); }
    const dot = (p, r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(p.x * k, p.y * k, r, 0, 7); ctx.fill(); };
    if (!player.inCar) dot(car, 3, car.color);
    for (const c of cops) dot(c, 3.5, Math.sin(now * 14) > 0 ? "#ff4e67" : "#55c8ff");
    dot(target, 5 + (calmMotion ? 0 : Math.sin(now * 5)), "#f9c546");
    ctx.translate(f.x * k, f.y * k); ctx.rotate(f.a); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-5, -5); ctx.lineTo(-5, 5); ctx.fill(); ctx.restore();
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = "#070912"; ctx.fillRect(0, 0, vw, vh);
    const menu = game.state === "menu", f = menu ? cam : focus();
    ctx.save(); ctx.translate(vw / 2 + rand(-shake, shake), vh / 2 + rand(-shake, shake)); ctx.scale(cam.zoom, cam.zoom); ctx.translate(-cam.x, -cam.y);
    drawGround();
    ctx.lineWidth = 5; for (const s of skids) { ctx.strokeStyle = `rgba(6,8,14,${Math.min(.6, s.life / 5)})`; ctx.beginPath(); ctx.moveTo(s.px, s.py); ctx.lineTo(s.x, s.y); ctx.stroke(); }
    if (!menu) drawTarget();
    drawProps();
    for (const p of people) if (p.gone <= 0 && onScreen(p, 20)) drawPerson(p.x, p.y, (p.t | 0) * Math.PI / 2 + (p.way < 0 ? Math.PI : 0), p.color);
    for (const t of traffic) drawCar(t, false);
    for (const c of cops) drawCar(c, true);
    if (!menu) { drawCar(car, false); if (!player.inCar) drawPerson(player.x, player.y, player.a, "#ff5a83", true); }
    drawLights();
    for (const p of particles) { ctx.globalAlpha = clamp(p.life / p.max, 0, 1) * .8; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill(); } ctx.globalAlpha = 1;
    drawPalms(f); drawBuildings(f);
    if (!menu) drawArrow(f);
    ctx.font = "800 26px 'Barlow Condensed', sans-serif"; ctx.textAlign = "center";
    for (const t of texts) { ctx.globalAlpha = clamp(t.life, 0, 1); ctx.strokeStyle = "#0d1420"; ctx.lineWidth = 5; ctx.strokeText(t.text, t.x, t.y); ctx.fillStyle = t.color; ctx.fillText(t.text, t.x, t.y); } ctx.globalAlpha = 1;
    if (game.bust > .1) { ctx.strokeStyle = "#ff5a83"; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(f.x, f.y, 48, -Math.PI / 2, -Math.PI / 2 + game.bust / 2 * Math.PI * 2); ctx.stroke(); }
    ctx.restore();
    if (game.state === "play") drawMinimap();
  }

  // ---------- HUD ----------
  const last = {};
  function put(id, value) { if (last[id] !== value) { last[id] = value; $(id).textContent = value; } }
  function bar(id, f, low) { const el = $(id); el.style.transform = `scaleX(${clamp(f, 0, 1)})`; el.classList.toggle("low", low); }
  function updateHud() {
    if (game.state === "menu") return;
    put("#mission-title", `Paczka ${Math.min(GOAL, game.count + 1)}/${GOAL}`);
    const meters = Math.round(dist(focus(), target) / 10) * 2;
    put("#mission-text", target.left > 0 ? `${meters} m do celu, ${Math.ceil(target.left)} s na napiwek` : `${meters} m do celu, napiwek przepadł`);
    bar("#time-bar", target.left / target.limit, target.left < 5);
    put("#cash", money(game.cash)); put("#speed", String(player.inCar ? Math.round(speedOf(car) * .42) : 0));
    bar("#health-bar", car.health / 100, car.health < 35); bar("#nitro-bar", car.nitro / 100, false);
    const hidden = game.wanted > 0 && game.evade > 0, stars = game.wanted + "|" + hidden;
    if (last.stars !== stars) { last.stars = stars; $("#wanted").innerHTML = `<b>${"★".repeat(game.wanted)}</b>${"★".repeat(5 - game.wanted)}`; $("#wanted").classList.toggle("lost", hidden); }
    put("#evade", !game.wanted ? "" : hidden ? `Ukryj się: ${Math.ceil(5 + game.wanted - game.evade)} s` : "Policja na ogonie");
  }

  // ---------- Sterowanie ----------
  const BIND = { KeyW: "up", ArrowUp: "up", KeyS: "down", ArrowDown: "down", KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right", Space: "hand", ShiftLeft: "nitro", ShiftRight: "nitro" };
  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === "KeyM" && !e.repeat) return toggleSound();
    if ((e.code === "Escape" || e.code === "KeyP") && !e.repeat) return togglePause();
    if (e.code === "KeyU" && !e.repeat) return toggleGarage();
    if (game.state !== "play") return;
    if (BIND[e.code]) { e.preventDefault(); if (!e.repeat) keys.add(BIND[e.code]); }
    if (e.repeat) return;
    if (e.code === "KeyE") useKey();
    if (e.code === "KeyR") tow();
  });
  addEventListener("keyup", e => { if (BIND[e.code]) keys.delete(BIND[e.code]); });
  addEventListener("blur", () => { if (game.state === "play") setState("pause"); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) { if (game.state === "play") setState("pause"); if (sound.ac) sound.ac.suspend(); } else if (sound.ac) sound.ac.resume(); });
  document.querySelectorAll(".touch [data-key]").forEach(b => {
    b.addEventListener("pointerdown", e => { e.preventDefault(); b.setPointerCapture(e.pointerId); keys.add(b.dataset.key); b.classList.add("down"); });
    for (const type of ["pointerup", "pointercancel"]) b.addEventListener(type, () => { keys.delete(b.dataset.key); b.classList.remove("down"); });
  });
  document.querySelectorAll(".touch [data-act]").forEach(b => b.addEventListener("click", () => ({ use: useKey, garage: toggleGarage, pause: togglePause })[b.dataset.act]()));
  shell.addEventListener("contextmenu", e => e.preventDefault());
  $("#btn-main").addEventListener("click", mainAction);
  $("#btn-new").addEventListener("click", newGame);
  $("#btn-sound").addEventListener("click", () => { initSound(); toggleSound(); });
  $("#garage-close").addEventListener("click", toggleGarage);
  $("#upgrades").addEventListener("click", e => { const b = e.target.closest("[data-buy]"); if (b) buy(b.dataset.buy); });
  PAINTS.forEach((color, k) => { const b = document.createElement("button"); b.type = "button"; b.dataset.paint = color; b.style.background = color; b.setAttribute("aria-label", `Lakier ${k + 1}`); b.addEventListener("click", () => { game.paint = car.color = color; save(); renderGarage(); }); $("#paint").append(b); });
  addEventListener("resize", resize);

  // ---------- Start ----------
  let previous = 0;
  function frame(t) {
    const dt = clamp((t - previous) / 1000, 0, .05); previous = t; now += dt;
    if (game.state === "play") { const steps = Math.ceil(dt / .017) || 1; for (let k = 0; k < steps && game.state === "play"; k++) update(dt / steps); }
    else if (game.state === "menu") for (const c of traffic) updateTraffic(c, dt, traffic);
    if (game.state !== "pause" && game.state !== "garage") updateEffects(dt);
    if (started || game.state === "menu") updateCamera(dt);
    draw(); updateHud(); updateSound(); requestAnimationFrame(frame);
  }
  resize(); resetWorld(); $("#btn-sound").textContent = `Dźwięk: ${sound.on ? "wł." : "wył."}`; setState("menu");
  // Napisy neonów są rysowane raz, więc po wczytaniu czcionki trzeba je odświeżyć.
  if (document.fonts) document.fonts.load("800 62px 'Barlow Condensed'").then(() => { for (const key of [...cache.keys()]) if (key.startsWith("sign")) cache.delete(key); }).catch(() => {});
  requestAnimationFrame(frame);
})();
