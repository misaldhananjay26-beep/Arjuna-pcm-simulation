/* Arjuna PCM Simulation — standalone, play-first.
   Original code, art and character. Physics checked against known answers.
   Design principles (inspired by PhET, not copied): picture-tile home per sim,
   no instructions first, drag objects directly, chunky controls on the right,
   linked vectors / graphs / numbers, old results persist for comparison. */
'use strict';
/* ---------- pure calculations — testable, no DOM ---------- */
const ArjunaCalc = {
  projectile(u, deg, g, h) {
    // Launch from height h (metres) above the ground. h=0 is the classic case.
    // T = (u.sin + sqrt((u.sin)^2 + 2 g h)) / g ; R = u.cos * T ; H = h + (u.sin)^2 / 2g
    // Verified: u=25, 45 deg, g=9.8 -> h=0: T=3.61 R=63.78 H=15.94
    //           u=25, 45 deg, g=9.8 -> h=10: T=4.10 R=72.56 H=25.94
    h = h || 0;
    const th = deg * Math.PI / 180, vy = u * Math.sin(th), vx = u * Math.cos(th);
    const T = (vy + Math.sqrt(vy * vy + 2 * g * h)) / g;
    return { R: vx * T, H: h + vy * vy / (2 * g), T: T };
  },
  gravityPresets: { Earth: 9.8, Moon: 1.62, Mars: 3.71, Jupiter: 24.79 },
  pendulumPeriod(L, g) { return 2*Math.PI*Math.sqrt(L/g); },
  ohms(V, R) { const I = V/R; return { I, P: V*I }; },
  lens(f, u) { // u = object distance (cm, positive), f = focal length (cm)
    const v = 1 / (1/f - 1/u); // >0 real (right), <0 virtual (left)
    return { v, m: -v/u };
  },
  ph(h) { return -Math.log10(h); },
  titrationPH(acidVol_ml, acidM, baseVol_ml, baseM) {
    const a = acidVol_ml/1000*acidM, b = baseVol_ml/1000*baseM;
    const tot = (acidVol_ml+baseVol_ml)/1000;
    if (Math.abs(a-b) < 1e-12) return 7;
    if (a > b) return -Math.log10((a-b)/tot);
    return 14 + Math.log10((b-a)/tot);
  },
  quadratic(a, b, c) {
    const d = b*b - 4*a*c, vx = -b/(2*a), vy = a*vx*vx + b*vx + c;
    const roots = d < 0 ? [] : d === 0 ? [vx] : [(-b-Math.sqrt(d))/(2*a), (-b+Math.sqrt(d))/(2*a)];
    return { d, vx, vy, roots };
  },
  unitCircle(deg) { const r = deg*Math.PI/180; return { sin: Math.sin(r), cos: Math.cos(r), tan: Math.tan(r) }; }
};
if (typeof globalThis !== 'undefined') globalThis.ArjunaCalc = ArjunaCalc;

/* ---------- game: points, levels, streaks, badges ---------- */
const Game = {
  load() {
    try { return JSON.parse(localStorage.getItem('arjun-game-v1')) || { score: 0, streak: 0, badges: [] }; }
    catch (e) { return { score: 0, streak: 0, badges: [] }; }
  },
  save(s) { try { localStorage.setItem('arjun-game-v1', JSON.stringify(s)); } catch (e) {} },
  state: null,
  level() { return Math.floor(this.state.score / 200) + 1; },
  award(simId, label) {
    const s = this.state;
    if (!s.badges.includes(simId)) s.badges.push(simId);
    s.score += 50; s.streak += 1; this.save(s); this.render();
    return s;
  },
  miss() { const s = this.state; s.streak = 0; this.save(s); this.render(); },
  render() {
    const s = this.state; if (!s) return;
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('score', s.score); set('level', this.level()); set('streak', s.streak);
    const b = document.getElementById('badges');
    if (b) b.textContent = s.badges.length ? s.badges.map(x => '🏅 ' + x).join('  ') : 'None yet — win your first challenge!';
    if (typeof renderLeader === 'function') renderLeader();
  }
};

/* ---------- v5: sound effects — Web Audio, synthesised, no audio files ----------
   Sounds stay off until the first user interaction (browser rule), and the
   mute toggle + volume in the sim bottom bar are always respected. */
const Sound = {
  ctx: null, muted: false, volume: 0.8, _lastTick: 0,
  load() { try { const s = JSON.parse(localStorage.getItem('arjun-sound') || '{}'); this.muted = !!s.muted; this.volume = (s.volume == null ? 0.8 : s.volume); } catch (e) {} },
  save() { try { localStorage.setItem('arjun-sound', JSON.stringify({ muted: this.muted, volume: this.volume })); } catch (e) {} },
  ensure() {
    if (this.muted) return false;
    try {
      if (!this.ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false; this.ctx = new AC(); }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    } catch (e) { return false; }
  },
  tone(freq, dur, type, vol, slideTo) {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime((vol == null ? 0.2 : vol) * this.volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.ctx.destination); o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur, freq, vol, sweepTo) {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime, len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(freq || 800, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime((vol == null ? 0.3 : vol) * this.volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.ctx.destination); src.start(t);
  },
  click() { this.tone(660, 0.05, 'square', 0.06); },
  tick() { const n = Date.now(); if (n - this._lastTick < 90) return; this._lastTick = n; this.tone(1250, 0.03, 'square', 0.04); },
  boom() { this.noise(0.5, 900, 0.5, 120); this.tone(95, 0.45, 'sine', 0.4, 38); },
  whoosh() { this.noise(0.6, 400, 0.22, 2400); },
  thud() { this.tone(90, 0.18, 'sine', 0.35, 45); this.noise(0.12, 300, 0.2); },
  pop() { this.tone(520, 0.09, 'sine', 0.2, 900); },
  ding() { this.tone(880, 0.3, 'sine', 0.18); this.tone(1318, 0.35, 'sine', 0.12); },
  chime() { const self = this; [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { self.tone(f, 0.35, 'sine', 0.18); }, i * 110); }); },
  pendulumTick() { this.tone(2000, 0.02, 'square', 0.035); }
};
if (typeof document !== 'undefined') {
  Sound.load();
  document.addEventListener('pointerdown', function () { Sound.ensure(); });
  document.addEventListener('keydown', function () { Sound.ensure(); });
}

/* ---------- v4: animated characters — original flat-vector SVG, no 3D, no Canva ----------
   Four different friends, each with own colours, outfit, prop and personality.
   They blink, bob, wave, think, point and cheer — animated with CSS keyframes
   (see styles.css) driven by requestAnimationFrame scenes. Blender is not
   installed here and heavy 3D would be slow on low-cost phones; Canva makes
   static posters, not live characters. SVG/Canvas is what PhET itself uses. */
const CHARACTERS = {
  arjun: { name: 'Arjun', role: 'Lead guide · teal lab coat, goggles & flask', colour: '#159a8d', guides: ['lens'],
    hello: 'Namaste! Teal coat, goggles on — I’ll cheer when you hit the target, and nudge you when a slider is hiding the answer.',
    cheer: 'YES! You did it! I knew you would.',
    think: 'Hmm — look closely. What happens if you change just ONE thing?' },
  priya: { name: 'Priya', role: 'Chemistry · purple apron & test tube', colour: '#5b21b6', guides: ['titration'],
    hello: 'Hi, I’m Priya! I mix, drip and measure — the test tube never lies.',
    cheer: 'Perfect reaction! That colour change was exactly on time.',
    think: 'Slow down near the jump — one drop can change everything.' },
  kabir: { name: 'Kabir', role: 'Physics · orange helmet & cannon', colour: '#f97316', guides: ['projectile', 'pendulum', 'ohms'],
    hello: 'Kabir here — helmet on, cannon loaded. Let’s make things move!',
    cheer: 'BOOM! Right on target! That was a beautiful shot.',
    think: 'So close! Try a little more speed — or a little less angle.' },
  meera: { name: 'Meera', role: 'Maths · yellow outfit, protractor & compass', colour: '#eab308', guides: ['quadratic', 'unitcircle'],
    hello: 'I’m Meera. Every curve has a pattern — let’s find it together.',
    cheer: 'Elegant! You found the pattern — that’s real maths.',
    think: 'Look at the numbers, not just the picture. What stays the same?' }
};
function characterSVG(id, mood) {
  const ch = CHARACTERS[id] || CHARACTERS.arjun, m = mood || 'idle';
  const face = (skin) => '<circle cx="50" cy="42" r="24" fill="' + skin + '"/>' +
    '<g class="ch-eyes"><circle cx="41" cy="42" r="2.6" fill="#26221a"/><circle cx="59" cy="42" r="2.6" fill="#26221a"/></g>' +
    '<path d="M42 54 Q50 60 58 54" stroke="#5b2d18" stroke-width="2.6" fill="none" stroke-linecap="round"/>' +
    '<circle cx="31" cy="51" r="3.4" fill="#e08a6a" opacity=".55"/><circle cx="69" cy="51" r="3.4" fill="#e08a6a" opacity=".55"/>';
  const arm = (sleeve, extra) => '<g class="ch-arm"><path d="M72 80 L87 58" stroke="' + sleeve + '" stroke-width="10" stroke-linecap="round"/><circle cx="88" cy="55" r="5.5" fill="#c98a5e"/>' + (extra || '') + '</g>';
  let inner = '';
  if (id === 'priya') {
    /* Canva look: lavender shirt, purple apron with tie + pocket, blue glove
       holding a test tube of green liquid, dark ponytail, bindi. */
    inner = '<g class="ch-bob">' + arm('#c4b5fd') +
      '<path d="M24 46 Q22 12 50 12 Q78 12 76 46 L76 70 L68 70 L68 46 Q68 30 50 28 Q32 30 32 46 Z" fill="#1f1a17"/>' +
      '<path d="M72 28 Q86 42 80 62" stroke="#1f1a17" stroke-width="9" fill="none" stroke-linecap="round"/>' +
      '<path d="M28 100 L28 80 Q50 66 72 80 L72 100 Z" fill="#c4b5fd" stroke="#26221a" stroke-width="2"/>' +
      '<path d="M38 74 L62 74 L64 100 L36 100 Z" fill="#5b21b6"/>' +
      '<path d="M44 82 L50 78 L56 82 L50 86 Z" fill="#3b0764"/>' +
      '<rect x="52" y="88" width="10" height="8" fill="none" stroke="#c4b5fd" stroke-width="1.4"/>' +
      '<g class="ch-head">' + face('#e0ac69') + '<circle cx="50" cy="31" r="2.2" fill="#c2410c"/></g>' +
      '<rect x="18" y="46" width="9" height="24" rx="3.5" fill="rgba(255,255,255,.85)" stroke="#26221a" stroke-width="1.6"/>' +
      '<rect x="19.5" y="60" width="6" height="8" rx="2" fill="#a3e635"/>' +
      '<circle cx="22" cy="72" r="5" fill="#2563eb"/></g>';
  } else if (id === 'kabir') {
    /* Canva look: orange hard hat, orange vest over a cream shirt, brown
       cargo trousers, holding a silver cannon barrel. */
    inner = '<g class="ch-bob">' + arm('#fff7ed') +
      '<path d="M28 100 L28 80 Q50 66 72 80 L72 100 Z" fill="#fff7ed" stroke="#26221a" stroke-width="2"/>' +
      '<path d="M30 78 L43 72 L43 100 L30 100 Z" fill="#f97316"/>' +
      '<path d="M70 78 L57 72 L57 100 L70 100 Z" fill="#f97316"/>' +
      '<rect x="33" y="84" width="7" height="6" fill="none" stroke="#c2410c" stroke-width="1.4"/>' +
      '<rect x="60" y="84" width="7" height="6" fill="none" stroke="#c2410c" stroke-width="1.4"/>' +
      '<g transform="rotate(-28 30 76)"><rect x="12" y="70" width="36" height="12" rx="6" fill="#9ca3af" stroke="#26221a" stroke-width="1.6"/><circle cx="48" cy="76" r="5.5" fill="#26221a"/><circle cx="48" cy="76" r="2.4" fill="#4b5563"/></g>' +
      '<g class="ch-head">' + face('#b07a4a') +
      '<path d="M26 42 Q26 14 50 14 Q74 14 74 42 L74 45 L26 45 Z" fill="#f97316"/>' +
      '<path d="M24 44 L76 44" stroke="#c2410c" stroke-width="4"/>' +
      '<path d="M45 30 L50 24 L55 30" stroke="#ffd54f" stroke-width="2.4" fill="none"/>' +
      '<path d="M44 52 Q50 55 56 52" stroke="#26221a" stroke-width="2" fill="none"/></g></g>';
  } else if (id === 'meera') {
    /* Canva look: yellow shirt + jumpsuit with a black belt, shoulder-length
       dark hair, teal protractor in one hand, drawing compass in the other. */
    inner = '<g class="ch-bob">' + arm('#facc15', '<path d="M88 55 L94 40 M88 55 L82 40" stroke="#64748b" stroke-width="2.4" stroke-linecap="round"/><circle cx="88" cy="40" r="3" fill="#26221a"/>') +
      '<path d="M24 48 Q22 12 50 12 Q78 12 76 48 L76 62 L66 62 L66 46 Q66 30 50 28 Q34 30 34 46 L34 62 L24 62 Z" fill="#3f2d20"/>' +
      '<path d="M28 100 L28 80 Q50 66 72 80 L72 100 Z" fill="#facc15" stroke="#26221a" stroke-width="2"/>' +
      '<rect x="28" y="88" width="44" height="5" fill="#26221a"/>' +
      '<rect x="46" y="87" width="8" height="7" fill="none" stroke="#facc15" stroke-width="1.6"/>' +
      '<g class="ch-head">' + face('#e0ac69') + '</g>' +
      '<path d="M14 76 A12 12 0 0 1 38 76 Z" fill="#5eead4" stroke="#0f766e" stroke-width="1.6"/>' +
      '<path d="M26 76 L26 68 M20 73 L22 67 M32 73 L30 67" stroke="#0f766e" stroke-width="1.2"/></g>';
  } else {
    /* arjun — Canva look: teal lab coat, goggles worn on the face,
       flask of green liquid in hand, short dark hair. */
    inner = '<g class="ch-bob">' + arm('#159a8d') +
      '<path d="M28 100 L28 80 Q50 66 72 80 L72 100 Z" fill="#159a8d" stroke="#26221a" stroke-width="2"/>' +
      '<path d="M44 72 L56 72 L54 100 L46 100 Z" fill="#fffdf4"/>' +
      '<path d="M47 74 L50 82 L53 74 Z" fill="#0f766e"/>' +
      '<circle cx="50" cy="90" r="1.8" fill="#0f766e"/><circle cx="50" cy="96" r="1.8" fill="#0f766e"/>' +
      '<path d="M18 60 h12 v6 l-4 12 h-4 l-4 -12 z" fill="#a7f3d0" stroke="#26221a" stroke-width="1.6"/>' +
      '<path d="M20 70 l-1.5 4 h9 l-1.5 -4 z" fill="#4ade80"/>' +
      '<circle cx="24" cy="72" r="1.4" fill="#0f766e"/><circle cx="27" cy="75" r="1" fill="#0f766e"/>' +
      '<g class="ch-head">' + face('#c98a5e') +
      '<path d="M26 40 Q26 16 50 16 Q74 16 74 40 Q70 26 50 24 Q30 26 26 40 Z" fill="#1f1a17"/>' +
      '<rect x="33" y="34" width="15" height="13" rx="5" fill="rgba(191,227,255,.55)" stroke="#26221a" stroke-width="2"/>' +
      '<rect x="52" y="34" width="15" height="13" rx="5" fill="rgba(191,227,255,.55)" stroke="#26221a" stroke-width="2"/>' +
      '<path d="M48 40 L52 40 M33 40 L28 41 M67 40 L72 41" stroke="#26221a" stroke-width="2"/></g></g>';
  }
  return '<svg class="char-svg mood-' + m + '" viewBox="0 0 100 100" role="img" aria-label="' + ch.name + ', ' + ch.role + '">' + inner + '</svg>';
}
let currentGuide = 'arjun';
function setGuide(id, mood, text) {
  currentGuide = id;
  ['char-slot-play', 'char-slot-home'].forEach(slotId => {
    const slot = document.getElementById(slotId);
    if (slot) slot.innerHTML = characterSVG(id, mood);
  });
  if (text != null) {
    const tip = document.getElementById('arjun-tip');
    if (tip) tip.textContent = text;
  }
}
function renderCrew() {
  const g = document.getElementById('crew-grid'); if (!g) return; g.innerHTML = '';
  Object.keys(CHARACTERS).forEach(id => {
    const ch = CHARACTERS[id];
    const d = el('div', 'crew-card');
    d.innerHTML = '<div class="char-slot">' + characterSVG(id, 'idle') + '</div>' +
      '<h3>' + ch.name + '</h3><div class="role">' + ch.role + '</div>' +
      '<p>“' + ch.hello + '”</p>' +
      '<a href="#/' + ch.guides[0] + '">Meet ' + ch.name + ' in a sim →</a>';
    g.appendChild(d);
  });
}
if (typeof globalThis !== 'undefined') globalThis.ArjunaChars = { CHARACTERS, characterSVG, setGuide, renderCrew };

/* ---------- v5: 3D characters built in code ----------
   Blender is not installed here and a real 3D engine would be heavy on
   low-cost phones, so the "3D" crew is built from simple low-poly shapes
   drawn with Canvas 2D: boxes with a darker side face, shaded spheres for
   heads, cylinders for arms — with real depth (turn = rotate around the
   vertical axis, face features shift with the turn, side faces appear and
   disappear). They turn, wave and cheer. The flat SVG crew stays as the
   fallback in lite mode / reduced motion. Colours match the Canva sheet. */
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt)), g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt)), b = Math.max(0, Math.min(255, (n & 255) + amt));
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}
const CHAR3D = {
  arjun: { skin: '#c98a5e', top: '#159a8d', bottom: '#1f2937', accent: '#0f766e', hat: 'hair', prop: 'flask' },
  priya: { skin: '#e0ac69', top: '#c4b5fd', bottom: '#5b21b6', accent: '#5b21b6', hat: 'ponytail', prop: 'tube' },
  kabir: { skin: '#b07a4a', top: '#f97316', bottom: '#57534e', accent: '#c2410c', hat: 'helmet', prop: 'cannon' },
  meera: { skin: '#e0ac69', top: '#facc15', bottom: '#facc15', accent: '#0f766e', hat: 'bob', prop: 'compass' }
};
function draw3DChar(c, id, o) {
  // o: x,y = feet position, s = height in px, rot = -1..1 (turn), mood, t = time
  const ch = CHAR3D[id] || CHAR3D.arjun, s = o.s || 120, x = o.x, t = o.t || 0;
  const rot = o.rot || 0, mood = o.mood || 'idle';
  const jump = mood === 'cheer' ? -Math.abs(Math.sin(t * 5)) * s * 0.14 : 0;
  const y = o.y + jump, side = rot * s * 0.09, fx = rot * s * 0.035; // face shifts with the turn
  const legH = s * 0.30, bodyH = s * 0.34, headR = s * 0.15;
  const hipY = y - legH, shY = hipY - bodyH, headY = shY - headR * 0.9;
  c.save();
  c.fillStyle = 'rgba(38,34,26,.18)';
  c.beginPath(); c.ellipse(x, o.y + 4, s * 0.26, s * 0.045, 0, 0, 7); c.fill();
  // legs (two low-poly boxes, darker on the turned side)
  c.fillStyle = shade(ch.bottom, rot > 0 ? -25 : 0); c.fillRect(x - s * 0.09 + side * 0.4, hipY, s * 0.075, legH);
  c.fillStyle = shade(ch.bottom, rot < 0 ? -25 : 0); c.fillRect(x + s * 0.015 + side * 0.4, hipY, s * 0.075, legH);
  c.fillStyle = '#26221a'; c.fillRect(x - s * 0.10 + side * 0.4, y - s * 0.03, s * 0.095, s * 0.03); c.fillRect(x + s * 0.005 + side * 0.4, y - s * 0.03, s * 0.095, s * 0.03);
  // body: front face + darker side face = real depth when turning
  c.fillStyle = ch.top; c.fillRect(x - s * 0.13 + side, shY, s * 0.26, bodyH);
  c.fillStyle = shade(ch.top, -35); c.fillRect(x + s * 0.13 + side, shY, Math.abs(side) + 2, bodyH);
  if (id === 'priya') { c.fillStyle = ch.accent; c.fillRect(x - s * 0.10 + side, shY + s * 0.06, s * 0.20, bodyH - s * 0.06); c.fillStyle = '#3b0764'; c.fillRect(x - s * 0.02 + side, shY + s * 0.10, s * 0.04, s * 0.03); }
  if (id === 'kabir') { c.fillStyle = '#fff7ed'; c.fillRect(x - s * 0.13 + side, shY, s * 0.05, bodyH); c.fillStyle = shade(ch.top, -25); c.fillRect(x - s * 0.05 + side, shY + s * 0.10, s * 0.06, s * 0.05); }
  if (id === 'meera') { c.fillStyle = '#26221a'; c.fillRect(x - s * 0.13 + side, shY + bodyH - s * 0.04, s * 0.26, s * 0.035); }
  // arms — mood decides the pose; waving arm swings with time
  const armW = s * 0.045;
  function arm(ax, ay, bx, by, col) { c.strokeStyle = col; c.lineWidth = armW; c.lineCap = 'round'; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); c.fillStyle = ch.skin; c.beginPath(); c.arc(bx, by, armW * 0.7, 0, 7); c.fill(); }
  const shL = [x - s * 0.13 + side, shY + s * 0.05], shR = [x + s * 0.13 + side, shY + s * 0.05];
  if (mood === 'cheer') { arm(shL[0], shL[1], shL[0] - s * 0.10, shY - s * 0.16, ch.top); arm(shR[0], shR[1], shR[0] + s * 0.10, shY - s * 0.16, ch.top); }
  else if (mood === 'wave') { arm(shL[0], shL[1], shL[0] - s * 0.06, hipY - s * 0.02, ch.top); const wv = Math.sin(t * 8) * s * 0.05; arm(shR[0], shR[1], shR[0] + s * 0.10 + wv, shY - s * 0.18, ch.top); }
  else if (mood === 'point') { arm(shL[0], shL[1], shL[0] - s * 0.06, hipY - s * 0.02, ch.top); arm(shR[0], shR[1], shR[0] + s * 0.22, shY + s * 0.08, ch.top); }
  else if (mood === 'think') { arm(shL[0], shL[1], shL[0] - s * 0.06, hipY - s * 0.02, ch.top); arm(shR[0], shR[1], shR[0] + s * 0.02, headY + headR * 0.7, ch.top); }
  else { arm(shL[0], shL[1], shL[0] - s * 0.05, hipY - s * 0.02, ch.top); arm(shR[0], shR[1], shR[0] + s * 0.05, hipY - s * 0.02, ch.top); }
  // head: shaded sphere (gradient = light from the left), face shifts with turn
  const hx = x + side * 0.6 + fx, hy = headY;
  const g = c.createRadialGradient(hx - headR * 0.4, hy - headR * 0.4, headR * 0.2, hx, hy, headR * 1.15);
  g.addColorStop(0, shade(ch.skin, 25)); g.addColorStop(1, shade(ch.skin, -25));
  c.fillStyle = g; c.beginPath(); c.arc(hx, hy, headR, 0, 7); c.fill();
  if (ch.hat === 'helmet') { c.fillStyle = ch.accent; c.beginPath(); c.arc(hx, hy - headR * 0.25, headR * 1.02, Math.PI, 0); c.fill(); c.fillRect(hx - headR * 1.1, hy - headR * 0.3, headR * 2.2, headR * 0.22); c.fillStyle = '#ffd54f'; c.fillRect(hx - headR * 0.15, hy - headR * 1.15, headR * 0.3, headR * 0.5); }
  else if (ch.hat === 'ponytail') { c.fillStyle = '#1f1a17'; c.beginPath(); c.arc(hx, hy - headR * 0.35, headR * 0.95, Math.PI, 0); c.fill(); c.fillStyle = '#1f1a17'; c.beginPath(); c.ellipse(hx + headR * 0.95, hy + headR * 0.5, headR * 0.28, headR * 0.7, 0.3, 0, 7); c.fill(); }
  else if (ch.hat === 'bob') { c.fillStyle = '#3f2d20'; c.beginPath(); c.arc(hx, hy - headR * 0.3, headR, Math.PI * 0.95, Math.PI * 2.05); c.fill(); c.fillRect(hx - headR, hy - headR * 0.3, headR * 0.25, headR * 0.9); c.fillRect(hx + headR * 0.75, hy - headR * 0.3, headR * 0.25, headR * 0.9); }
  else { c.fillStyle = '#1f1a17'; c.beginPath(); c.arc(hx, hy - headR * 0.3, headR * 0.95, Math.PI, 0); c.fill(); }
  // goggles for Arjun
  if (id === 'arjun') { c.fillStyle = 'rgba(191,227,255,.6)'; c.strokeStyle = '#26221a'; c.lineWidth = 1.5; c.beginPath(); c.arc(hx - headR * 0.38, hy - headR * 0.05, headR * 0.26, 0, 7); c.fill(); c.stroke(); c.beginPath(); c.arc(hx + headR * 0.38, hy - headR * 0.05, headR * 0.26, 0, 7); c.fill(); c.stroke(); }
  // eyes + smile (shift with the turn so the face really turns)
  c.fillStyle = '#26221a';
  c.beginPath(); c.arc(hx - headR * 0.38 + fx, hy - headR * 0.02, headR * 0.09, 0, 7); c.fill();
  c.beginPath(); c.arc(hx + headR * 0.38 + fx, hy - headR * 0.02, headR * 0.09, 0, 7); c.fill();
  c.strokeStyle = '#5b2d18'; c.lineWidth = 1.6; c.beginPath(); c.arc(hx + fx, hy + headR * 0.28, headR * 0.35, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
  // prop in the right hand
  const px = shR[0] + s * 0.05, py = hipY - s * 0.02;
  if (ch.prop === 'flask') { c.fillStyle = '#a7f3d0'; c.strokeStyle = '#26221a'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(px - 4, py - 14); c.lineTo(px + 4, py - 14); c.lineTo(px + 9, py); c.lineTo(px - 9, py); c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#4ade80'; c.fillRect(px - 7, py - 5, 14, 5); }
  else if (ch.prop === 'tube') { c.fillStyle = 'rgba(255,255,255,.85)'; c.strokeStyle = '#26221a'; c.fillRect(px - 3, py - 18, 7, 18); c.strokeRect(px - 3, py - 18, 7, 18); c.fillStyle = '#a3e635'; c.fillRect(px - 2, py - 8, 5, 7); }
  else if (ch.prop === 'cannon') { c.fillStyle = '#9ca3af'; c.strokeStyle = '#26221a'; c.beginPath(); c.arc(px + 8, py - 6, 7, 0, 7); c.fill(); c.stroke(); }
  else if (ch.prop === 'compass') { c.strokeStyle = '#64748b'; c.lineWidth = 2; c.beginPath(); c.moveTo(px, py - 16); c.lineTo(px - 6, py + 2); c.moveTo(px, py - 16); c.lineTo(px + 6, py + 2); c.stroke(); }
  c.restore();
}
if (typeof globalThis !== 'undefined') globalThis.Arjuna3D = { CHAR3D, draw3DChar, shade };
if (typeof globalThis !== 'undefined') globalThis.ArjunaSound = Sound;

/* 3D crew viewer on the home page: the four friends stand in a row, slowly
   turning, waving in turn; tap the canvas (or Cheer) and they all jump. */
let crew3DMode = 'idle', crew3DCheerUntil = 0;
function drawCrew3D() {
  const cv = document.getElementById('crew3d'); if (!cv) return;
  const home = document.getElementById('view-home');
  if (home && home.hidden) { requestAnimationFrame(drawCrew3D); return; }
  const c = cv.getContext('2d'), W = cv.width, H = cv.height, t = nowSec();
  const reduced = (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches) || (document.body && document.body.classList.contains('lite'));
  c.fillStyle = '#7ec8f7'; c.fillRect(0, 0, W, H);
  drawClouds(c, reduced ? 0 : t, W);
  c.fillStyle = '#4caf50'; c.fillRect(0, H - 46, W, 46);
  const ids = ['arjun', 'priya', 'kabir', 'meera'];
  ids.forEach(function (id, i) {
    const rot = reduced ? 0 : Math.sin(t * (crew3DMode === 'turn' ? 1.4 : 0.55) + i * 1.4) * (crew3DMode === 'turn' ? 0.9 : 0.55);
    let mood = 'idle';
    if (t < crew3DCheerUntil) mood = 'cheer';
    else if (!reduced && Math.floor(t / 2.2) % 4 === i) mood = 'wave';
    draw3DChar(c, id, { x: 90 + i * 180, y: H - 46, s: 150, rot: rot, mood: mood, t: t + i });
    c.fillStyle = '#26221a'; c.font = 'bold 15px Georgia'; c.textAlign = 'center';
    c.fillText(CHARACTERS[id].name, 90 + i * 180, H - 12); c.textAlign = 'left';
  });
  if (!reduced) requestAnimationFrame(drawCrew3D);
}
function crewCheer() { crew3DCheerUntil = nowSec() + 2; if (typeof Sound !== 'undefined') Sound.chime(); }


/* ---------- v3 shared play controls ---------- */
let pendingMode = null, currentMode = null, slowMode = false, stepFn = null, eraseFn = null;
let swStart = null, swTimer = null;

/* ---------- sim catalogue ---------- */
const SIMS = [
  { id:'projectile', title:'Projectile Motion', subject:'physics', grade:'Class 11 · JEE', guide:'kabir',
    blurb:'Blast a pumpkin out of a cannon and hit the target. Change the angle and speed — the arc, the vectors and the numbers all follow.',
    challenge:'Hit the target exactly: land within 1.0 m of the flag.', tip:'Drag the cannon barrel to aim. Fire once, watch the old arc stay — then change just ONE thing and fire again.',
    modes:[{k:'intro',label:'Intro',desc:'Just you, the cannon and the target.'},{k:'vectors',label:'Vectors',desc:'Velocity and gravity arrows on the pumpkin.'},{k:'drag',label:'Drag',desc:'Air resistance slows the pumpkin down.'}] },
  { id:'pendulum', title:'Pendulum Lab', subject:'physics', grade:'Class 11', guide:'kabir',
    blurb:'Drag the bob, let go, and watch it swing. Length, gravity and friction decide the period — and the energy bars trade places.',
    challenge:'Make the period exactly 2.0 s (within 0.05 s) by choosing the right length.', tip:'Drag the blue bob sideways and let go. Longer string = slower swing. Try the Energy mode to see KE and PE swap.',
    modes:[{k:'intro',label:'Intro',desc:'Swing and time it.'},{k:'energy',label:'Energy',desc:'Live KE / PE / thermal bars.'},{k:'lab',label:'Lab',desc:'Ruler, stopwatch and period trace.'}] },
  { id:'ohms', title:'Ohm’s Law Circuit', subject:'physics', grade:'Class 10 · JEE', guide:'kabir',
    blurb:'Wire a battery, a resistor and a bulb. Turn the voltage up and watch the electrons run faster and the bulb glow brighter.',
    challenge:'Get exactly 2.0 A through the circuit.', tip:'Drag the battery to change voltage, drag the resistor to change resistance. The dots ARE the current — faster dots, bigger current.',
    modes:[{k:'intro',label:'Intro',desc:'Build the circuit.'},{k:'lab',label:'Lab',desc:'Ammeter, voltmeter and power readout.'}] },
  { id:'lens', title:'Lens & Ray Diagrams', subject:'physics', grade:'Class 10 · 12', guide:'arjun',
    blurb:'Drag the candle in front of a lens and watch its image form, flip and grow. The rays draw themselves.',
    challenge:'Make a real image exactly twice as tall as the object (|m| = 2).', tip:'Drag the candle left and right. When the image goes virtual, it jumps to your side of the lens — upright!',
    modes:[{k:'intro',label:'Intro',desc:'One lens, one candle.'},{k:'lab',label:'Lab',desc:'Ruler, focal points and the lens formula.'}] },
  { id:'titration', title:'pH Explorer & Titration', subject:'chemistry', grade:'Class 11 · JEE', guide:'priya',
    blurb:'Drip base into acid and watch the pH meter climb — slowly, then all at once at the equivalence point. Find it.',
    challenge:'Stop at the equivalence point: 20.0 mL of base, pH 7.', tip:'Add base 1 mL at a time near the jump. The curve is flat, flat, flat — then it leaps.',
    modes:[{k:'intro',label:'Intro',desc:'Explore pH with the slider.'},{k:'lab',label:'Titration Lab',desc:'Burette, flask and the pH curve.'}] },
  { id:'quadratic', title:'Quadratic Explorer', subject:'maths', grade:'Class 10 · 11', guide:'meera',
    blurb:'Bend a parabola with your fingers on the sliders. Roots, vertex and discriminant move with it — no algebra first, play first.',
    challenge:'Make both roots exactly −2 and 3.', tip:'Drag a — the parabola flips. Drag c — it slides up and down. Watch the roots appear and vanish.',
    modes:[{k:'intro',label:'Intro',desc:'Play with the curve.'},{k:'lab',label:'Lab',desc:'Roots, vertex and discriminant.'}] },
  { id:'unitcircle', title:'Unit Circle', subject:'maths', grade:'Class 11', guide:'meera',
    blurb:'Drag the point around the circle and watch sin, cos and tan grow and shrink — the waves draw themselves as you go.',
    challenge:'Find an angle where sin θ = cos θ (within 0.01).', tip:'Drag the point on the circle. At 45° the two bars are exactly the same height. Why?',
    modes:[{k:'intro',label:'Intro',desc:'Drag the point.'},{k:'lab',label:'Lab',desc:'Sine and cosine waves.'}] }
];
const SUBJ = { physics:{label:'Physics', cls:'phys'}, chemistry:{label:'Chemistry', cls:'chem'}, maths:{label:'Maths', cls:'math'} };

/* ---------- tiny helpers ---------- */
const $ = s => document.querySelector(s);
const canvas = () => document.getElementById('canvas');
const ctxOf = () => canvas().getContext('2d');
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
function fmt(n, d) { return Number(n).toFixed(d === undefined ? 2 : d); }
/* v4: one shared clock for all scene animation (clouds drift, flames flicker,
   bubbles rise, shadows breathe) — smooth 60fps via requestAnimationFrame. */
function nowSec() { return (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) / 1000; }
function drawClouds(c, t, W) {
  c.fillStyle = 'rgba(255,255,255,.9)';
  for (let i = 0; i < 3; i++) {
    const x = ((120 + i * 260 + t * (6 + i * 3)) % (W + 160)) - 80, y = 42 + i * 26;
    c.beginPath(); c.arc(x, y, 16, 0, 7); c.arc(x + 18, y - 6, 13, 0, 7); c.arc(x + 36, y, 15, 0, 7); c.fill();
  }
}
function drawShadow(c, x, groundY, w) {
  c.fillStyle = 'rgba(38,34,26,.18)';
  c.beginPath(); c.ellipse(x, groundY, Math.max(4, w), 4.5, 0, 0, 7); c.fill();
}
function confetti(c, x, y) {
  const parts = [];
  for (let i = 0; i < 110; i++) parts.push({ x, y, vx: (Math.random()-.5)*8, vy: -Math.random()*8-2, col: ['#c2410c','#3949ab','#0f766e','#b45309','#2e7d32','#f97316'][i%6], r: 3+Math.random()*4, life: 70+Math.random()*40, sq: i % 3 === 0 });
  let frame = 0;
  (function tick() {
    if (frame++ > 95) return;
    parts.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += .25; p.life--; });
    c.save();
    parts.forEach(p => { if (p.life > 0) { c.fillStyle = p.col; if (p.sq) { c.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2); } else { c.beginPath(); c.arc(p.x, p.y, p.r, 0, 7); c.fill(); } } });
    c.restore();
    requestAnimationFrame(tick);
  })();
}
function win(sim, msg) {
  if (typeof Sound !== 'undefined') Sound.chime();
  const s = Game.award(sim.id, sim.title);
  const wb = document.getElementById('winbox');
  wb.innerHTML = '🎉 ' + msg + ' <b>+50 points!</b> Streak: ' + s.streak + ' · Level ' + Game.level() + ' · Badge earned: 🏅 ' + sim.title;
  wb.classList.add('show');
  const c = ctxOf(); if (c) { confetti(c, 360, 120); confetti(c, 200, 90); }
  // the sim's guide jumps for joy, then settles back to idle
  const ch = CHARACTERS[currentGuide] || CHARACTERS.arjun;
  setGuide(currentGuide, 'cheer', ch.cheer + ' ' + msg + ' Try another sim and keep the streak alive!');
  setTimeout(() => { if (current === sim) setGuide(currentGuide, 'idle'); }, 1800);
}

/* ---------- library / home ---------- */
function thumbSVG(sim) {
  const scenes = {
    projectile: '<rect width="300" height="120" fill="#7ec8f7"/><rect y="96" width="300" height="24" fill="#4caf50"/><circle cx="60" cy="60" r="16" fill="#c2410c"/><path d="M60 60 L120 30" stroke="#26221a" stroke-width="6"/><path d="M75 88 Q150 10 240 88" stroke="#3949ab" stroke-width="3" fill="none" stroke-dasharray="5 4"/><circle cx="240" cy="88" r="7" fill="#ff9800"/>',
    pendulum: '<rect width="300" height="120" fill="#fffdf4"/><line x1="150" y1="10" x2="150" y2="70" stroke="#26221a" stroke-width="3"/><circle cx="150" cy="80" r="16" fill="#3949ab" stroke="#26221a" stroke-width="2"/><rect x="18" y="10" width="14" height="100" fill="#ffd54f" stroke="#26221a"/>',
    ohms: '<rect width="300" height="120" fill="#fffdf4"/><rect x="40" y="30" width="220" height="60" fill="none" stroke="#26221a" stroke-width="4"/><rect x="130" y="22" width="40" height="16" fill="#c2410c"/><circle cx="240" cy="60" r="14" fill="#ffd54f" stroke="#26221a" stroke-width="2"/>',
    lens: '<rect width="300" height="120" fill="#eef4ff"/><ellipse cx="150" cy="60" rx="10" ry="44" fill="#bfe3ff" stroke="#3949ab" stroke-width="2"/><path d="M60 88 L60 44 M60 88 L54 88 M60 44 L66 44" stroke="#c2410c" stroke-width="4"/><path d="M240 88 L240 76" stroke="#3949ab" stroke-width="4"/>',
    titration: '<rect width="300" height="120" fill="#fffdf4"/><path d="M120 30 h60 v30 l-18 40 h-24 l-18 -40 z" fill="#f48fb1" stroke="#26221a" stroke-width="2"/><rect x="140" y="8" width="20" height="26" fill="#bfe3ff" stroke="#26221a"/>',
    quadratic: '<rect width="300" height="120" fill="#fffdf4"/><path d="M40 20 Q150 110 260 20" stroke="#b45309" stroke-width="4" fill="none"/><line x1="150" y1="8" x2="150" y2="112" stroke="#ddd" stroke-width="1"/><line x1="20" y1="60" x2="280" y2="60" stroke="#ddd" stroke-width="1"/>',
    unitcircle: '<rect width="300" height="120" fill="#fffdf4"/><circle cx="150" cy="60" r="46" fill="none" stroke="#b45309" stroke-width="3"/><line x1="150" y1="60" x2="182" y2="20" stroke="#3949ab" stroke-width="3"/><circle cx="182" cy="20" r="6" fill="#c2410c"/>'
  };
  return '<svg viewBox="0 0 300 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' + (scenes[sim.id] || '') + '</svg>';
}
function renderCards(grid, list) {
  grid.innerHTML = '';
  list.forEach(s => {
    const card = el('article', 'card');
    card.innerHTML = '<div class="thumb">' + thumbSVG(s) + '</div><div class="card-body">' +
      '<span class="tag ' + SUBJ[s.subject].cls + '">' + SUBJ[s.subject].label + ' · ' + s.grade + '</span>' +
      '<h3>' + s.title + '</h3><p>' + s.blurb + '</p>' +
      '<a class="open-btn" href="#/' + s.id + '">▶ Play</a></div>';
    grid.appendChild(card);
  });
  if (!grid.children.length) grid.innerHTML = '<p>No sims match that search. Try “cannon”, “pH” or “circle”.</p>';
}
function renderLibrary(filter, q) {
  const list = SIMS.filter(s => (filter === 'all' || s.subject === filter) && (!q || (s.title + ' ' + s.blurb).toLowerCase().includes(q)));
  const grid = document.getElementById('library'); if (grid) renderCards(grid, list);
  const bg = document.getElementById('browse-grid'); if (bg) renderCards(bg, list);
  const bc = document.getElementById('browse-count');
  if (bc) bc.textContent = list.length + ' of ' + SIMS.length + ' simulations — Physics ' + SIMS.filter(x => x.subject === 'physics').length + ' · Chemistry ' + SIMS.filter(x => x.subject === 'chemistry').length + ' · Maths ' + SIMS.filter(x => x.subject === 'maths').length;
}

/* ---------- router & sim shell ---------- */
let current = null, raf = null;
function stopLoop() { if (raf) cancelAnimationFrame(raf); raf = null; }
function route() {
  stopLoop();
  const hash = location.hash || '#/';
  const home = document.getElementById('view-home'), browse = document.getElementById('view-browse'), simv = document.getElementById('view-sim');
  if (hash === '#/browse' || hash === '#browse') {
    home.hidden = true; browse.hidden = false; simv.hidden = true; current = null; return;
  }
  const id = hash.replace('#/', '').replace('#', '');
  const sim = SIMS.find(s => s.id === id);
  home.hidden = !!sim; browse.hidden = true; simv.hidden = !sim;
  if (!sim) { current = null; return; }
  openSim(sim);
}
/* v4: sliders glide with easing instead of jumping, and get ◀ ▶ step buttons
   (PhET's chunky step controls) — one tap moves exactly one step, smoothly. */
function glideTo(inp, out, target, unit, oninput) {
  const from = parseFloat(inp.value);
  const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  const dur = 180;
  const rafFn = (typeof requestAnimationFrame !== 'undefined') ? requestAnimationFrame : function (fn) { setTimeout(function () { fn((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()); }, 16); };
  (function frame(now) {
    const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3); // easeOutCubic
    const v = from + (target - from) * e;
    inp.value = String(Math.round(v * 100) / 100);
    out.textContent = inp.value + ' ' + unit;
    oninput(parseFloat(inp.value));
    if (p < 1) rafFn(frame);
  })((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now());
}
function sliderRow(label, min, max, step, val, unit, oninput) {
  const d = el('div', 'ctl');
  d.innerHTML = '<label><span>' + label + '</span><output>' + val + ' ' + unit + '</output></label>' +
    '<div class="ctl-row"><button type="button" class="step-btn" aria-label="Decrease ' + label + '">◀</button>' +
    '<input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '">' +
    '<button type="button" class="step-btn" aria-label="Increase ' + label + '">▶</button></div>';
  const inp = d.querySelector('input'), out = d.querySelector('output');
  inp.addEventListener('input', () => { out.textContent = inp.value + ' ' + unit; if (typeof Sound !== 'undefined') Sound.tick(); oninput(parseFloat(inp.value)); });
  const btns = d.querySelectorAll('.step-btn');
  if (btns[0]) btns[0].addEventListener('click', () => glideTo(inp, out, Math.max(min, parseFloat(inp.value) - step), unit, oninput));
  if (btns[1]) btns[1].addEventListener('click', () => glideTo(inp, out, Math.min(max, parseFloat(inp.value) + step), unit, oninput));
  return d;
}
function selectRow(label, options, val, onchg) {
  const d = el('div', 'ctl');
  d.innerHTML = '<label><span>' + label + '</span></label>' +
    '<select aria-label="' + label + '">' + options.map(function (o) { return '<option value="' + o[1] + '"' + (String(o[1]) === String(val) ? ' selected' : '') + '>' + o[0] + '</option>'; }).join('') + '</select>';
  d.querySelector('select').addEventListener('change', function (e) { onchg(e.target.value); });
  return d;
}
function checkRow(label, checked, onchg) {
  const d = el('div', 'ctl');
  d.innerHTML = '<label style="justify-content:flex-start;gap:8px"><input type="checkbox"' + (checked ? ' checked' : '') + '> ' + label + '</label>';
  d.querySelector('input').addEventListener('change', e => onchg(e.target.checked));
  return d;
}
function setReadouts(list) {
  const box = document.getElementById('readouts'); box.innerHTML = '';
  list.forEach(r => {
    const d = el('div', 'readout');
    d.innerHTML = '<div class="k">' + r[0] + '</div><div class="v">' + r[1] + ' <span class="u">' + (r[2] || '') + '</span></div>';
    box.appendChild(d);
  });
}
function setTheory(html) { document.getElementById('theory').innerHTML = html; }
function setTip(t, mood) {
  const e = document.getElementById('arjun-tip'); if (e) e.textContent = t;
  if (mood) setGuide(currentGuide, mood); // guide reacts: 'think' tilts head, 'point' points at the slider
}
function renderSimTabs(sim) {
  const tabs = document.getElementById('sim-tabs'); if (!tabs) return; tabs.innerHTML = '';
  sim.modes.forEach(m => {
    const b = el('button', '');
    b.textContent = m.label;
    b.setAttribute('aria-pressed', String(currentMode === m.k));
    b.addEventListener('click', () => { pendingMode = m.k; openSim(sim); });
    tabs.appendChild(b);
  });
  const bb = document.getElementById('bb-name'); if (bb) bb.textContent = sim.title;
}
function modeTiles(sim, start) {
  // PhET-style picture-tile home: big illustrated tiles, no instructions first.
  const tiles = document.getElementById('sim-tiles');
  const home = document.getElementById('sim-home'), play = document.getElementById('sim-play');
  const enter = k => {
    currentMode = k;
    if (home) home.hidden = true;
    if (play) play.hidden = false;
    renderSimTabs(sim);
    start(k);
  };
  if (pendingMode && sim.modes.some(m => m.k === pendingMode)) {
    const pm = pendingMode; pendingMode = null; enter(pm); return;
  }
  if (home) home.hidden = false;
  if (play) play.hidden = true;
  currentMode = null; renderSimTabs(sim);
  if (!tiles) { enter(sim.modes[0].k); return; }
  tiles.innerHTML = '';
  sim.modes.forEach(m => {
    const b = el('button', 'mode-tile');
    b.innerHTML = '<span class="tile-thumb">' + thumbSVG(sim) + '</span>' +
      '<span class="tile-body"><h3>' + m.label + '</h3><p>' + m.desc + '</p></span>';
    b.addEventListener('click', () => enter(m.k));
    tiles.appendChild(b);
  });
}
function openSim(sim) {
  current = sim;
  currentGuide = sim.guide || 'arjun';
  setGuide(currentGuide, 'idle');
  stepFn = null; eraseFn = null; slowMode = false;
  const sp = document.getElementById('btn-speed'); if (sp) { sp.textContent = 'Normal speed'; sp.setAttribute('aria-pressed', 'false'); }
  const ht = document.getElementById('sim-home-title'); if (ht) ht.textContent = sim.title;
  const hs = document.getElementById('sim-home-sub'); if (hs) hs.textContent = SUBJ[sim.subject].label + ' · ' + sim.grade + ' · ' + sim.blurb;
  const htip = document.getElementById('sim-home-tip'); if (htip) htip.textContent = (CHARACTERS[currentGuide] || CHARACTERS.arjun).name + ': ' + sim.tip;
  document.getElementById('sim-title').textContent = sim.title;
  document.getElementById('sim-sub').textContent = SUBJ[sim.subject].label + ' · ' + sim.grade + ' · ' + sim.blurb;
  document.getElementById('challenge-text').textContent = sim.challenge;
  document.getElementById('winbox').classList.remove('show');
  document.getElementById('winbox').textContent = '';
  document.getElementById('controls').innerHTML = '';
  setGuide(currentGuide, 'idle');
  setTip((CHARACTERS[currentGuide] || CHARACTERS.arjun).name + ': ' + sim.tip);
  document.getElementById('btn-play').textContent = '▶ Play';
  SIM_BUILDERS[sim.id](sim);
}

/* ---------- PROJECTILE ---------- */
function buildProjectile(sim) {
  // v5 fix: the user could not make the object go HIGH — there was no height
  // control and the physics assumed launch from the ground (h = 0). Now the
  // cannon sits on a pedestal you can raise (slider 0–20 m, or drag the
  // cannon itself up/down), and the physics includes h:
  //   T = (u.sin + sqrt((u.sin)^2 + 2 g h)) / g,  R = u.cos * T,
  //   Hmax = h + (u.sin)^2 / 2g.  h=0: 25 m/s, 45 deg, 9.8 -> R=63.78, H=15.94, T=3.61
  //   h=10: same shot -> T=4.10, R=72.56, H=25.94 (verified by calculation).
  const st = { u: 25, ang: 45, g: 9.8, h: 0, target: 64, mass: 5, dragK: 0.02, drag: false, vectors: false, shots: [], ball: null, t: 0, playing: false, flash: 0, dustT: null, dustX: 0 };
  const W = 720, H = 420, ground = 360, ox = 70, oy = ground;
  const pred = () => ArjunaCalc.projectile(st.u, st.ang, st.g, st.h);
  const scale = () => { const p = pred(); return Math.min(6.2, (W - 140) / Math.max(p.R, st.target + 8, 30), 300 / Math.max(p.H, 25)); };
  const pivot = () => ({ x: ox, y: oy - st.h * scale() - 14 });
  function fire() {
    if (typeof Sound !== 'undefined') { Sound.boom(); Sound.whoosh(); }
    st.ball = { x: 0, y: st.h, vx: st.u * Math.cos(st.ang * Math.PI / 180), vy: st.u * Math.sin(st.ang * Math.PI / 180), trail: [[0, st.h]] };
    st.t = 0; st.playing = true; st.flash = 6;
    document.getElementById('btn-play').textContent = '⏸ Pause';
  }
  function draw() {
    const c = ctxOf(), s = scale(), p = pred(), pv = pivot();
    const tNow = nowSec();
    c.fillStyle = '#7ec8f7'; c.fillRect(0, 0, W, 300);
    c.fillStyle = '#ffd54f'; c.beginPath(); c.arc(620, 56, 26, 0, 7); c.fill();
    c.strokeStyle = 'rgba(255,213,79,.8)'; c.lineWidth = 3;
    for (let i = 0; i < 8; i++) { const a = tNow * 0.15 + i * Math.PI / 4; c.beginPath(); c.moveTo(620 + Math.cos(a) * 32, 56 + Math.sin(a) * 32); c.lineTo(620 + Math.cos(a) * 42, 56 + Math.sin(a) * 42); c.stroke(); }
    drawClouds(c, tNow, W);
    c.fillStyle = '#4caf50'; c.fillRect(0, ground, W, H - ground);
    c.fillStyle = '#388e3c'; c.fillRect(0, ground, W, 6);
    // height ruler on the left — 0 to 20 m, in the same scale as the scene
    c.fillStyle = '#26221a'; c.font = 'bold 12px sans-serif'; c.fillText('height', 18, ground - 20 * s - 8);
    c.strokeStyle = '#26221a'; c.lineWidth = 2; c.beginPath(); c.moveTo(34, ground); c.lineTo(34, ground - 20 * s); c.stroke();
    for (let m = 0; m <= 20; m += 5) { const y = ground - m * s; c.fillRect(28, y, 12, 2); c.font = '11px sans-serif'; c.fillText(m + ' m', 44, y + 4); }
    // distance ruler along the ground
    c.fillStyle = '#26221a'; c.font = '12px sans-serif';
    for (let m = 0; m <= 90; m += 10) { const x = ox + m * s; if (x > W - 20) break; c.fillRect(x, ground, 1, 8); c.fillText(m + ' m', x - 10, ground + 22); }
    // target: red-white rings + flag (draggable)
    const tx = ox + st.target * s;
    drawShadow(c, ox, ground + 2, 30); drawShadow(c, tx, ground + 2, 18); drawShadow(c, tx + 44, ground + 2, 8);
    c.fillStyle = '#fff'; c.beginPath(); c.arc(tx, ground - 4, 16, 0, 7); c.fill();
    c.fillStyle = '#d32f2f'; c.beginPath(); c.arc(tx, ground - 4, 11, 0, 7); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(tx, ground - 4, 5, 0, 7); c.fill();
    c.strokeStyle = '#26221a'; c.beginPath(); c.moveTo(tx + 16, ground - 4); c.lineTo(tx + 16, ground - 42); c.stroke();
    c.fillStyle = '#c2410c'; c.fillRect(tx + 16, ground - 42, 22, 14); c.fillStyle = '#fff'; c.font = 'bold 10px sans-serif'; c.fillText('TARGET', tx + 18, ground - 32);
    // scale man next to target
    c.strokeStyle = '#26221a'; c.lineWidth = 2;
    c.beginPath(); c.arc(tx + 44, ground - 34, 5, 0, 7); c.stroke();
    c.beginPath(); c.moveTo(tx + 44, ground - 29); c.lineTo(tx + 44, ground - 12); c.moveTo(tx + 44, ground - 24); c.lineTo(tx + 36, ground - 18); c.moveTo(tx + 44, ground - 24); c.lineTo(tx + 52, ground - 18); c.moveTo(tx + 44, ground - 12); c.lineTo(tx + 38, ground); c.moveTo(tx + 44, ground - 12); c.lineTo(tx + 50, ground); c.stroke();
    c.fillStyle = '#ff7043'; c.fillRect(tx + 39, ground - 26, 10, 8);
    // old arcs persist for comparison
    st.shots.forEach(sh => {
      c.strokeStyle = 'rgba(57,73,171,.45)'; c.setLineDash([4, 4]); c.beginPath();
      sh.forEach((pt, i) => { const x = ox + pt[0] * s, y = oy - pt[1] * s; i ? c.lineTo(x, y) : c.moveTo(x, y); });
      c.stroke(); c.setLineDash([]);
      const last = sh[sh.length - 1]; c.fillStyle = '#ff9800'; c.beginPath(); c.arc(ox + last[0] * s, oy - last[1] * s, 5, 0, 7); c.fill();
    });
    // pedestal (grows with launch height) + cannon, draggable barrel + height
    c.fillStyle = '#8d6e63'; c.fillRect(ox - 26, pv.y + 6, 52, ground - (pv.y + 6) + 8);
    c.fillStyle = '#6d4c41'; c.fillRect(ox - 30, ground - 6, 60, 8);
    const th = st.ang * Math.PI / 180;
    c.save(); c.translate(pv.x, pv.y); c.rotate(-th);
    c.fillStyle = '#d32f2f'; c.fillRect(0, -11, 52, 22); c.fillStyle = '#7f0000'; c.fillRect(44, -13, 10, 26);
    c.restore();
    c.fillStyle = '#26221a'; c.beginPath(); c.arc(pv.x, pv.y, 9, 0, 7); c.fill();
    c.strokeStyle = '#616161'; c.lineWidth = 2; c.beginPath(); c.arc(pv.x, pv.y, 58, -th, 0); c.stroke();
    c.fillStyle = '#26221a'; c.font = 'bold 13px sans-serif'; c.fillText(st.ang + '°', pv.x + 62, pv.y - 20);
    c.font = 'bold 12px sans-serif'; c.fillText('h = ' + fmt(st.h, 1) + ' m — drag cannon up/down', pv.x + 62, pv.y + 4);
    // Kabir, our 3D physics guide, stands by the cannon and cheers on a hit
    if (typeof draw3DChar === 'function') draw3DChar(c, 'kabir', { x: ox - 58, y: ground, s: 62, rot: 0.35, mood: st.playing ? 'cheer' : 'idle', t: tNow });
    if (st.flash > 0) { c.fillStyle = '#ffeb3b'; c.beginPath(); c.arc(pv.x + Math.cos(th) * 62, pv.y - Math.sin(th) * 62, 14 + st.flash, 0, 7); c.fill(); st.flash--; }
    // ball + trail + vectors (trail starts at launch height)
    if (st.ball) {
      const b = st.ball;
      c.strokeStyle = '#3949ab'; c.setLineDash([3, 4]); c.beginPath();
      b.trail.forEach((pt, i) => { const x = ox + pt[0] * s, y = oy - pt[1] * s; i ? c.lineTo(x, y) : c.moveTo(x, y); });
      c.stroke(); c.setLineDash([]);
      const bx = ox + b.x * s, by = oy - b.y * s;
      drawShadow(c, bx, ground + 2, 13 * Math.max(0.35, 1 - b.y / 70));
      b.trail.slice(-14).forEach((pt, i) => { c.fillStyle = 'rgba(255,152,0,' + (0.15 + i * 0.045) + ')'; c.beginPath(); c.arc(ox + pt[0] * s, oy - pt[1] * s, 3 + i * 0.25, 0, 7); c.fill(); });
      if (st.vectors) {
        const vx = b.vx, vy = b.vy, vm = Math.hypot(vx, vy) || 1;
        c.strokeStyle = '#2e7d32'; c.lineWidth = 3; c.beginPath(); c.moveTo(bx, by); c.lineTo(bx + vx / vm * 46, by - vy / vm * 46); c.stroke();
        c.strokeStyle = '#b3261e'; c.beginPath(); c.moveTo(bx, by); c.lineTo(bx, by + 34); c.stroke();
        c.fillStyle = '#2e7d32'; c.font = '12px sans-serif'; c.fillText('v', bx + vx / vm * 50, by - vy / vm * 50);
      }
      c.fillStyle = '#ff9800'; c.beginPath(); c.arc(bx, by, 9, 0, 7); c.fill(); c.strokeStyle = '#7a4a00'; c.stroke();
    }
    if (st.dustT) {
      const age = nowSec() - st.dustT;
      if (age < 0.8) {
        const dx = ox + st.dustX * s;
        c.strokeStyle = 'rgba(141,110,99,' + (0.7 * (1 - age / 0.8)) + ')'; c.lineWidth = 3;
        c.beginPath(); c.arc(dx, ground - 4, 6 + age * 34, 0, 7); c.stroke();
        c.beginPath(); c.arc(dx, ground - 4, 3 + age * 20, 0, 7); c.stroke();
      }
    }
    setReadouts([['Range', fmt(p.R), 'm'], ['Max height', fmt(p.H), 'm'], ['Flight time', fmt(p.T), 's'], ['Launch height', fmt(st.h, 1), 'm'], ['Gravity', fmt(st.g, 2), 'm/s²']]);
  }
  function step() {
    if (!st.playing) return;
    const dt = (slowMode ? 0.5 : 1) / 60, b = st.ball; if (!b) return;
    const kd = st.drag ? st.dragK / st.mass : 0, sp = Math.hypot(b.vx, b.vy);
    const ax = -kd * sp * b.vx, ay = -st.g - kd * sp * b.vy;
    b.vx += ax * dt; b.vy += ay * dt; b.x += b.vx * dt; b.y += b.vy * dt; st.t += dt;
    b.trail.push([b.x, Math.max(0, b.y)]);
    if (b.y <= 0 && st.t > 0.05) {
      b.y = 0; st.playing = false;
      if (typeof Sound !== 'undefined') Sound.thud();
      st.dustT = nowSec(); st.dustX = b.x;
      document.getElementById('btn-play').textContent = '▶ Fire again';
      st.shots.push(b.trail.slice());
      const land = b.x, hit = Math.abs(land - st.target) <= 1;
      if (hit) win(sim, 'Bullseye! The pumpkin landed ' + fmt(land) + ' m — right on the target.');
      else { Game.miss(); setTip(Math.abs(land - st.target) < 6 ? 'So close — ' + fmt(land) + ' m! Nudge the speed a little and fire again.' : 'It landed at ' + fmt(land) + ' m. The target is at ' + fmt(st.target) + ' m — change the angle, speed or height.', 'think'); }
    }
  }
  function loop() { step(); draw(); if (current === sim) raf = requestAnimationFrame(loop); }
  stepFn = () => { if (!st.ball) { setTip('Fire once first, then Step moves the pumpkin one frame at a time.'); return; } const was = st.playing; st.playing = true; step(); st.playing = was; draw(); };
  eraseFn = () => { st.shots = []; st.ball = null; st.playing = false; document.getElementById('btn-play').textContent = '▶ Fire'; draw(); setTip('Old arcs erased — fire again to compare fresh shots.'); };
  const ctl = document.getElementById('controls');
  ctl.appendChild(sliderRow('Launch angle', 5, 85, 1, st.ang, '°', v => { st.ang = v; }));
  ctl.appendChild(sliderRow('Initial speed', 5, 40, 1, st.u, 'm/s', v => { st.u = v; }));
  ctl.appendChild(sliderRow('Launch height — raise the cannon!', 0, 20, 0.5, st.h, 'm', v => { st.h = v; }));
  ctl.appendChild(sliderRow('Gravity', 1.6, 25, 0.1, st.g, 'm/s²', v => { st.g = v; syncGravSelect(); }));
  const ranges = () => ctl.querySelectorAll('input[type=range]');
  const gravSel = selectRow('Gravity — planet', [['Earth · 9.8 m/s²', '9.8'], ['Moon · 1.62 m/s²', '1.62'], ['Mars · 3.71 m/s²', '3.71'], ['Jupiter · 24.79 m/s²', '24.79'], ['Custom', 'custom']], '9.8', v => {
    if (v !== 'custom') { st.g = parseFloat(v); const inp = ranges()[3], out = ctl.querySelectorAll('output')[3]; if (inp && out) { inp.value = st.g; out.textContent = st.g + ' m/s²'; } }
  });
  ctl.appendChild(gravSel);
  function syncGravSelect() { const sel = gravSel.querySelector('select'); if (!sel) return; const match = ['9.8', '1.62', '3.71', '24.79'].find(x => Math.abs(parseFloat(x) - st.g) < 0.01); sel.value = match || 'custom'; }
  ctl.appendChild(sliderRow('Target distance — drag the flag too', 20, 90, 1, st.target, 'm', v => { st.target = v; }));
  ctl.appendChild(sliderRow('Pumpkin mass', 0.5, 10, 0.5, st.mass, 'kg', v => { st.mass = v; }));
  ctl.appendChild(sliderRow('Air drag coefficient', 0, 0.05, 0.001, st.dragK, '', v => { st.dragK = v; }));
  ctl.appendChild(checkRow('Show velocity & gravity vectors', false, v => { st.vectors = v; }));
  ctl.appendChild(checkRow('Air resistance (Drag mode)', false, v => { st.drag = v; }));
  const hint = el('p', 'note', 'Keyboard: click the canvas, then ↑ ↓ change angle, ← → change speed, Space fires. Sliders also work with arrow keys when focused.');
  ctl.appendChild(hint);
  document.getElementById('btn-play').onclick = () => { if (st.playing) { st.playing = false; document.getElementById('btn-play').textContent = '▶ Resume'; } else fire(); };
  document.getElementById('btn-reset').onclick = () => { st.shots = []; st.ball = null; st.playing = false; st.h = 0; document.getElementById('btn-play').textContent = '▶ Fire'; document.getElementById('winbox').classList.remove('show'); setTip(sim.tip); };
  document.getElementById('btn-challenge').onclick = () => { setTip('Challenge: land within 1.0 m of the flag at ' + fmt(st.target) + ' m. Hint: 45° gives the longest range — for a shorter target, lower the speed. Raising the height adds range too!'); };
  const cv = canvas(); cv.tabIndex = 0;
  cv.onkeydown = e => {
    if (e.key === 'ArrowUp') { st.ang = Math.min(85, st.ang + 1); ranges()[0].value = st.ang; ranges()[0].dispatchEvent(new Event('input')); e.preventDefault(); }
    else if (e.key === 'ArrowDown') { st.ang = Math.max(5, st.ang - 1); ranges()[0].value = st.ang; ranges()[0].dispatchEvent(new Event('input')); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { st.u = Math.min(40, st.u + 1); ranges()[1].value = st.u; ranges()[1].dispatchEvent(new Event('input')); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { st.u = Math.max(5, st.u - 1); ranges()[1].value = st.u; ranges()[1].dispatchEvent(new Event('input')); e.preventDefault(); }
    else if (e.key === ' ') { if (!st.playing) fire(); e.preventDefault(); }
  };
  // drag: barrel = aim, cannon base = raise/lower, flag = move target
  cv.onpointerdown = e => {
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * 720 / r.width, y = (e.clientY - r.top) * 420 / r.height;
    const s = scale(), pv = pivot(), tx = ox + st.target * s;
    const dist = Math.hypot(x - pv.x, y - pv.y);
    const setRange = (idx, val, unit) => { const inp = ranges()[idx], out = ctl.querySelectorAll('output')[idx]; if (inp && out) { inp.value = val; out.textContent = val + ' ' + unit; } };
    if (Math.abs(x - tx) < 30 && y > ground - 55) {
      const move = ev => { const mx = (ev.clientX - r.left) * 720 / r.width; st.target = Math.max(20, Math.min(90, Math.round((mx - ox) / s))); setRange(4, st.target, 'm'); };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
      addEventListener('pointermove', move); addEventListener('pointerup', up); return;
    }
    if (dist < 36) {
      const move = ev => { const my = (ev.clientY - r.top) * 420 / r.height; st.h = Math.max(0, Math.min(20, Math.round(((ground - my) / s) * 2) / 2)); setRange(2, st.h, 'm'); };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
      addEventListener('pointermove', move); addEventListener('pointerup', up); return;
    }
    if (dist < 100) {
      const move = ev => { const mx = (ev.clientX - r.left) * 720 / r.width, my = (ev.clientY - r.top) * 420 / r.height; st.ang = Math.max(5, Math.min(85, Math.round(Math.atan2(pv.y - my, mx - pv.x) * 180 / Math.PI))); setRange(0, st.ang, '°'); };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up);
        const snapped = Math.max(5, Math.min(85, Math.round(st.ang / 5) * 5));
        if (snapped !== st.ang) { const inp = ranges()[0], out = ctl.querySelectorAll('output')[0]; if (inp && out) glideTo(inp, out, snapped, '°', v => { st.ang = v; }); }
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    }
  };
  setTheory('<details open><summary>Theory — in one breath</summary><p>From height <code>h</code>: time <code>T = (u·sinθ + √((u·sinθ)² + 2gh)) / g</code>, range <code>R = u·cosθ · T</code>, top <code>H = h + (u·sinθ)² / 2g</code>. Higher launch = longer flight = longer range. 45° gives maximum range only from the ground.</p></details><details><summary>Check it yourself</summary><p>u = 25 m/s, θ = 45°, g = 9.8 → h = 0 m: R = 63.78 m, H = 15.94 m, T = 3.61 s. h = 10 m: R = 72.56 m, H = 25.94 m, T = 4.10 s. On the Moon (g = 1.62) the same shot flies over 380 m!</p></details><details><summary>Keyboard & drag</summary><p>Click the canvas, then ↑ ↓ aim, ← → speed, Space fires. Drag the cannon base up/down to change height, drag the barrel to aim, drag the flag to move the target.</p></details>');
  modeTiles(sim, mode => { if (mode === 'vectors') st.vectors = true; if (mode === 'drag') st.drag = true; setTip(sim.tip); loop(); });
  draw();
}

/* ---------- PENDULUM ---------- */
function buildPendulum(sim) {
  const st = { L: 1.0, g: 9.8, th: 0.6, w: 0, playing: false, mode: 'intro', trace: [], t: 0, friction: false };
  const W = 720, H = 420, px = 360, py = 40, scale = 130;
  function draw() {
    const c = ctxOf();
    c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H);
    // yellow ruler on the left
    c.fillStyle = '#ffd54f'; c.fillRect(24, 30, 16, 300); c.strokeStyle = '#26221a'; c.strokeRect(24, 30, 16, 300);
    c.fillStyle = '#26221a'; c.font = '10px sans-serif';
    for (let i = 0; i <= 10; i++) { c.fillRect(24, 30 + i * 30, 8, 1); c.fillText((2 - i * 0.2).toFixed(1) + ' m', 44, 34 + i * 30); }
    // wooden stand beam + soft sky
    c.fillStyle = '#8d6e63'; c.fillRect(px - 110, 26, 220, 12);
    c.fillStyle = '#8d6e63'; c.fillRect(px - 6, 38, 12, 8);
    // protractor arc
    c.strokeStyle = '#9e9e9e'; c.beginPath(); c.arc(px, py, 70, 0, Math.PI); c.stroke();
    // string + glossy blue bob labelled 1
    const bx = px + Math.sin(st.th) * st.L * scale, by = py + Math.cos(st.th) * st.L * scale;
    c.strokeStyle = '#26221a'; c.lineWidth = 2; c.beginPath(); c.moveTo(px, py); c.lineTo(bx, by); c.stroke();
    c.fillStyle = '#3949ab'; c.beginPath(); c.arc(bx, by, 22, 0, 7); c.fill();
    c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.arc(bx - 7, by - 7, 7, 0, 7); c.fill();
    c.fillStyle = '#fff'; c.font = 'bold 16px Georgia'; c.textAlign = 'center'; c.fillText('1', bx, by + 6); c.textAlign = 'left';
    // shadow under the bob — it slides as the bob swings, giving it weight
    drawShadow(c, bx, py + st.L * scale + 30, 20 * Math.max(0.4, 1 - Math.abs(Math.sin(st.th)) * 0.4));
    c.fillStyle = '#26221a'; c.font = '13px sans-serif'; c.fillText('θ = ' + fmt(st.th * 180 / Math.PI, 1) + '°', px + 84, py + 10);
    // energy bars (Energy mode) or period trace (Lab mode)
    const T = ArjunaCalc.pendulumPeriod(st.L, st.g);
    const h = py + Math.cos(st.th) * st.L * scale, hTop = py + st.L * scale;
    const PE = (h - py) / (st.L * scale); // 0 at bottom..1 at top (normalised)
    const KE = Math.max(0, 1 - PE);
    if (st.mode === 'energy') {
      const bw = 180, bx0 = 480, by0 = 330;
      c.fillStyle = '#26221a'; c.font = 'bold 13px sans-serif'; c.fillText('Energy', bx0, by0 - 8);
      [['KE', KE, '#2e7d32'], ['PE', PE, '#3949ab'], ['Heat', 0.08, '#ef6c00']].forEach((b, i) => {
        c.fillStyle = '#eee'; c.fillRect(bx0, by0 + i * 26, bw, 16);
        c.fillStyle = b[2]; c.fillRect(bx0, by0 + i * 26, bw * Math.min(1, b[1]), 16);
        c.fillStyle = '#26221a'; c.font = '12px sans-serif'; c.fillText(b[0], bx0 + bw + 6, by0 + i * 26 + 13);
      });
    }
    if (st.mode === 'lab') {
      c.strokeStyle = '#3949ab'; c.beginPath();
      st.trace.forEach((p, i) => { const x = 470 + i * 2, y = 300 - p * 40; i ? c.lineTo(x, y) : c.moveTo(x, y); });
      c.stroke();
      c.fillStyle = '#26221a'; c.font = '12px sans-serif'; c.fillText('Period trace — angle over time', 470, 270);
    }
    setReadouts([['Period', fmt(T), 's'], ['Length', fmt(st.L, 2), 'm'], ['Angle', fmt(st.th * 180 / Math.PI, 1), '°'], ['Gravity', fmt(st.g, 1), 'm/s²']]);
  }
  function step() {
    if (!st.playing) return;
    const dt = (slowMode ? 0.5 : 1) / 60;
    const prevTh = st.th;
    st.w += -(st.g / st.L) * Math.sin(st.th) * dt;
    if (prevTh !== 0 && Math.sign(st.th) !== Math.sign(prevTh) && typeof Sound !== 'undefined') Sound.pendulumTick();
    if (st.friction) st.w *= 0.995; // friction bleeds energy into heat
    st.th += st.w * dt; st.t += dt;
    st.trace.push(st.th); if (st.trace.length > 110) st.trace.shift();
    const T = ArjunaCalc.pendulumPeriod(st.L, st.g);
    if (Math.abs(T - 2) <= 0.05 && st.t > 1) {
      st.playing = false;
      win(sim, 'Perfect period! T = ' + fmt(T) + ' s — exactly 2 seconds a swing.');
    }
  }
  function loop() { step(); draw(); if (current === sim) raf = requestAnimationFrame(loop); }
  stepFn = () => { const was = st.playing; st.playing = true; step(); st.playing = was; draw(); };
  const ctl = document.getElementById('controls');
  ctl.appendChild(sliderRow('Length', 0.3, 2, 0.05, st.L, 'm', v => { st.L = v; }));
  ctl.appendChild(sliderRow('Gravity', 1.6, 25, 0.1, st.g, 'm/s²', v => { st.g = v; }));
  ctl.appendChild(sliderRow('Start angle', 5, 60, 1, 30, '°', v => { st.th = v * Math.PI / 180; st.w = 0; }));
  ctl.appendChild(checkRow('Friction (slows the swing)', false, v => { st.friction = v; }));
  document.getElementById('btn-play').onclick = () => { st.playing = !st.playing; document.getElementById('btn-play').textContent = st.playing ? '⏸ Pause' : '▶ Swing'; };
  document.getElementById('btn-reset').onclick = () => { st.th = 0.6; st.w = 0; st.t = 0; st.trace = []; st.playing = false; document.getElementById('btn-play').textContent = '▶ Swing'; document.getElementById('winbox').classList.remove('show'); };
  document.getElementById('btn-challenge').onclick = () => { setTip('Challenge: period 2.0 s. Hint: T = 2π√(L/g). With g = 9.8, what L gives T = 2? Try L ≈ 1.0 m — then fine-tune.'); };
  canvas().onpointerdown = e => {
    const r = canvas().getBoundingClientRect(), x = (e.clientX - r.left) * 720 / r.width, y = (e.clientY - r.top) * 420 / r.height;
    const bx = px + Math.sin(st.th) * st.L * scale, by = py + Math.cos(st.th) * st.L * scale;
    if (Math.hypot(x - bx, y - by) < 40) {
      st.playing = false;
      const move = ev => { const mx = (ev.clientX - r.left) * 720 / r.width, my = (ev.clientY - r.top) * 420 / r.height; st.th = Math.max(-1.1, Math.min(1.1, Math.atan2(mx - px, my - py))); st.w = 0; };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); st.playing = true; document.getElementById('btn-play').textContent = '⏸ Pause'; };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    }
  };
  setTheory('<details open><summary>Theory — in one breath</summary><p>Period <code>T = 2π√(L/g)</code> — it does not depend on the mass, or (for small angles) on how far you pull it. Energy swaps: at the top it is all potential, at the bottom all kinetic.</p></details>');
  modeTiles(sim, mode => { st.mode = mode; setTip(sim.tip); loop(); });
  draw();
}

/* ---------- OHM'S LAW CIRCUIT ---------- */
function buildOhms(sim) {
  const st = { V: 9, R: 4.5, dots: [], playing: true, mode: 'intro' };
  for (let i = 0; i < 24; i++) st.dots.push(i / 24);
  const path = [ [120, 300], [120, 110], [600, 110], [600, 300], [120, 300] ];
  function pointAt(t) {
    const segs = [[0, 1], [1, 2], [2, 3], [3, 0]];
    const lens = segs.map(s => Math.hypot(path[s[1]][0] - path[s[0]][0], path[s[1]][1] - path[s[0]][1]));
    const total = lens.reduce((a, b) => a + b, 0);
    let d = t * total;
    for (let i = 0; i < 4; i++) {
      if (d <= lens[i]) { const f = d / lens[i]; return [path[segs[i][0]][0] + (path[segs[i][1]][0] - path[segs[i][0]][0]) * f, path[segs[i][0]][1] + (path[segs[i][1]][1] - path[segs[i][0]][1]) * f]; }
      d -= lens[i];
    }
    return path[0];
  }
  function draw() {
    const c = ctxOf(), o = ArjunaCalc.ohms(st.V, st.R);
    c.fillStyle = '#fffdf4'; c.fillRect(0, 0, 720, 420);
    c.strokeStyle = '#26221a'; c.lineWidth = 4; c.beginPath();
    path.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); c.stroke();
    // battery (left) — drag it to change voltage
    c.fillStyle = '#c2410c'; c.fillRect(104, 170, 32, 60); c.fillStyle = '#fff'; c.font = 'bold 18px sans-serif'; c.fillText('+', 114, 196); c.fillText('−', 116, 222);
    c.fillStyle = '#26221a'; c.font = '13px sans-serif'; c.fillText('Battery ' + fmt(st.V, 1) + ' V — drag me', 60, 250);
    // resistor (top) — drag it to change resistance
    c.fillStyle = '#3949ab'; c.fillRect(330, 96, 60, 28); c.fillStyle = '#fff'; c.font = 'bold 12px sans-serif'; c.fillText(fmt(st.R, 1) + ' Ω', 338, 115);
    c.fillStyle = '#26221a'; c.font = '13px sans-serif'; c.fillText('Resistor — drag me', 330, 145);
    // bulb (right) — brightness follows power, with a warm radial glow
    const glow = Math.min(1, o.P / 40);
    if (c.createRadialGradient) {
      const g = c.createRadialGradient(600, 205, 4, 600, 205, 54);
      g.addColorStop(0, 'rgba(255,213,79,' + (0.85 * glow) + ')'); g.addColorStop(1, 'rgba(255,213,79,0)');
      c.fillStyle = g; c.beginPath(); c.arc(600, 205, 54, 0, 7); c.fill();
    }
    c.fillStyle = 'rgba(255,213,79,' + glow + ')'; c.beginPath(); c.arc(600, 205, 34, 0, 7); c.fill();
    // sparks dance off the filament when the current is big
    if (o.I > 3) {
      const ts = nowSec();
      c.fillStyle = '#ff9800';
      for (let i = 0; i < 4; i++) { const a = ts * 3 + i * 1.7; c.beginPath(); c.arc(600 + Math.cos(a) * (24 + (i % 2) * 8), 205 + Math.sin(a * 1.3) * 22, 2.4, 0, 7); c.fill(); }
    }
    c.fillStyle = '#ffd54f'; c.beginPath(); c.arc(600, 205, 20, 0, 7); c.fill(); c.strokeStyle = '#26221a'; c.stroke();
    c.fillStyle = '#26221a'; c.font = '13px sans-serif'; c.fillText('Bulb', 585, 260);
    // electron dots — speed IS the current
    c.fillStyle = '#0f766e';
    st.dots.forEach(t => { const p = pointAt(t); c.beginPath(); c.arc(p[0], p[1], 5, 0, 7); c.fill(); });
    c.fillStyle = '#26221a'; c.font = '14px sans-serif';
    c.fillText('The teal dots are electrons. Faster dots = bigger current.', 150, 350);
    if (st.mode === 'lab') { c.fillText('Ammeter: ' + fmt(o.I) + ' A    Voltmeter: ' + fmt(st.V, 1) + ' V', 150, 375); }
    setReadouts([['Current', fmt(o.I), 'A'], ['Voltage', fmt(st.V, 1), 'V'], ['Resistance', fmt(st.R, 1), 'Ω'], ['Power', fmt(o.P, 1), 'W']]);
    if (Math.abs(o.I - 2) < 0.02 && !st.won) { st.won = true; win(sim, 'Exactly 2.0 A! V ÷ R = ' + fmt(st.V, 1) + ' ÷ ' + fmt(st.R, 1) + ' = 2.0 A.'); }
  }
  function loop() {
    if (st.playing) { const o = ArjunaCalc.ohms(st.V, st.R); st.dots = st.dots.map(t => (t + o.I * 0.0012 + 0.0004) % 1); }
    draw(); if (current === sim) raf = requestAnimationFrame(loop);
  }
  const ctl = document.getElementById('controls');
  ctl.appendChild(sliderRow('Voltage', 1, 24, 0.5, st.V, 'V', v => { st.V = v; st.won = false; }));
  ctl.appendChild(sliderRow('Resistance', 1, 100, 0.5, st.R, 'Ω', v => { st.R = v; st.won = false; }));
  ctl.appendChild(checkRow('Electrons flowing (Play/Pause)', true, v => { st.playing = v; }));
  document.getElementById('btn-play').onclick = () => { st.playing = !st.playing; document.getElementById('btn-play').textContent = st.playing ? '⏸ Pause' : '▶ Flow'; };
  document.getElementById('btn-reset').onclick = () => { st.V = 9; st.R = 4.5; st.won = false; document.getElementById('winbox').classList.remove('show'); };
  document.getElementById('btn-challenge').onclick = () => { setTip('Challenge: exactly 2.0 A. Hint: I = V ÷ R. Pick any V, then set R = V ÷ 2. Try V = 9 V, R = 4.5 Ω.'); };
  canvas().onpointerdown = e => {
    const r = canvas().getBoundingClientRect(), x = (e.clientX - r.left) * 720 / r.width, y = (e.clientY - r.top) * 420 / r.height;
    const zone = (x > 90 && x < 150 && y > 150 && y < 250) ? 'V' : (x > 320 && x < 400 && y > 85 && y < 140) ? 'R' : null;
    if (!zone) return;
    const move = ev => {
      const mx = (ev.clientX - r.left) * 720 / r.width;
      if (zone === 'V') st.V = Math.max(1, Math.min(24, Math.round((mx / 720) * 24 * 2) / 2));
      else st.R = Math.max(1, Math.min(100, Math.round((mx / 720) * 100 * 2) / 2));
      st.won = false;
      const ins = ctl.querySelectorAll('input[type=range]');
      if (ins[0]) { ins[0].value = st.V; ins[0].dispatchEvent(new Event('input')); }
      if (ins[1]) { ins[1].value = st.R; ins[1].dispatchEvent(new Event('input')); }
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };
  setTheory('<details open><summary>Theory — in one breath</summary><p><code>V = IR</code> and <code>P = VI</code>. More voltage pushes electrons faster; more resistance slows them down. The bulb glows brighter when more power is dissipated in it.</p></details>');
  modeTiles(sim, mode => { st.mode = mode; setTip(sim.tip); loop(); });
  draw();
}

/* ---------- LENS ---------- */
function buildLens(sim) {
  const st = { f: 10, u: 25, h: 6, mode: 'intro' };
  const W = 720, H = 420, cx = 360, axis = 260, pxPerCm = 9;
  function draw() {
    const c = ctxOf(), r = ArjunaCalc.lens(st.f, st.u);
    c.fillStyle = '#eef4ff'; c.fillRect(0, 0, W, H);
    // ruler
    c.fillStyle = '#26221a'; c.font = '11px sans-serif';
    for (let cm = -30; cm <= 30; cm += 5) { const x = cx + cm * pxPerCm; c.fillRect(x, axis + 120, 1, 8); c.fillText(cm + '', x - 6, axis + 138); }
    // axis + lens
    c.strokeStyle = '#26221a'; c.lineWidth = 2; c.beginPath(); c.moveTo(20, axis); c.lineTo(700, axis); c.stroke();
    c.fillStyle = 'rgba(191,227,255,.85)'; c.strokeStyle = '#3949ab'; c.lineWidth = 2;
    c.beginPath(); c.ellipse(cx, axis, 12, 90, 0, 0, Math.PI * 2); c.fill(); c.stroke();
    // focal points
    [-st.f, st.f].forEach(f => { const x = cx + f * pxPerCm; c.fillStyle = '#c2410c'; c.beginPath(); c.arc(x, axis, 4, 0, 7); c.fill(); c.fillText('F', x - 3, axis + 20); });
    c.fillText('2F', cx - 2 * st.f * pxPerCm - 5, axis + 20); c.fillText('2F', cx + 2 * st.f * pxPerCm - 5, axis + 20);
    // object candle (draggable)
    const ox = cx - st.u * pxPerCm, oh = st.h * 8;
    c.strokeStyle = '#c2410c'; c.lineWidth = 5; c.beginPath(); c.moveTo(ox, axis); c.lineTo(ox, axis - oh); c.stroke();
    // flickering candle flame — it breathes, it is alive, not a diagram dot
    const fl = nowSec(), fr = 5 + Math.sin(fl * 13) * 1.1 + Math.sin(fl * 29) * 0.6;
    c.fillStyle = 'rgba(255,152,0,.28)'; c.beginPath(); c.arc(ox, axis - oh - 8, fr + 8, 0, 7); c.fill();
    c.fillStyle = '#ff9800'; c.beginPath(); c.arc(ox, axis - oh - 8, fr, 0, 7); c.fill();
    c.fillStyle = '#ffd54f'; c.beginPath(); c.arc(ox, axis - oh - 7, fr * 0.55, 0, 7); c.fill();
    c.fillStyle = '#26221a'; c.font = '13px sans-serif'; c.fillText('Object — drag me', ox - 40, axis + 40);
    // rays: parallel -> through F; centre straight; focal -> parallel
    const iy = axis - r.m * oh; // image tip y (m negative = inverted)
    const ix = cx + r.v * pxPerCm;
    c.lineWidth = 2;
    const ray = (pts, col) => { c.strokeStyle = col; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke(); };
    ray([[ox, axis - oh], [cx, axis - oh], [ix, iy]], '#2e7d32');
    ray([[ox, axis - oh], [cx, axis], [ix, iy]], '#3949ab');
    if (r.v > 0) ray([[ox, axis - oh], [cx - st.f * pxPerCm > ox ? cx - st.f * pxPerCm : ox, axis], [cx, axis - oh], [ix, iy]], '#b45309');
    // image arrow: solid if real, dashed if virtual
    c.strokeStyle = '#3949ab'; c.lineWidth = 4; c.setLineDash(r.v < 0 ? [6, 5] : []);
    c.beginPath(); c.moveTo(ix, axis); c.lineTo(ix, iy); c.stroke(); c.setLineDash([]);
    c.fillStyle = '#3949ab'; c.font = 'bold 13px sans-serif';
    c.fillText(r.v > 0 ? 'Real image' : 'Virtual image', Math.min(620, Math.max(20, ix - 30)), iy - 8);
    setReadouts([['Image distance', fmt(r.v, 1), 'cm'], ['Magnification', fmt(r.m, 2), '×'], ['Object distance', fmt(st.u, 1), 'cm'], ['Focal length', fmt(st.f, 1), 'cm']]);
    if (Math.abs(Math.abs(r.m) - 2) < 0.05 && r.v > 0 && !st.won) { st.won = true; win(sim, 'Magnification exactly 2×! A real, inverted image twice as tall as the candle.'); }
  }
  function loop() { draw(); if (current === sim) raf = requestAnimationFrame(loop); }
  const ctl = document.getElementById('controls');
  ctl.appendChild(sliderRow('Focal length', 5, 20, 0.5, st.f, 'cm', v => { st.f = v; st.won = false; }));
  ctl.appendChild(sliderRow('Object distance', 8, 35, 0.5, st.u, 'cm', v => { st.u = v; st.won = false; }));
  ctl.appendChild(sliderRow('Object height', 3, 9, 0.5, st.h, 'cm', v => { st.h = v; }));
  document.getElementById('btn-play').textContent = '▶ Trace rays';
  document.getElementById('btn-play').onclick = () => { setTip('Rays traced! Green: parallel ray bends through F. Blue: centre ray goes straight. Orange: focal ray leaves parallel.'); };
  document.getElementById('btn-reset').onclick = () => { st.f = 10; st.u = 25; st.won = false; document.getElementById('winbox').classList.remove('show'); };
  document.getElementById('btn-challenge').onclick = () => { setTip('Challenge: |m| = 2, real image. Hint: m = −v/u and 1/f = 1/v − 1/u. Try u = 15 cm with f = 10 cm — then check v.'); };
  canvas().onpointerdown = e => {
    const r = canvas().getBoundingClientRect(), x = (e.clientX - r.left) * 720 / r.width;
    const ox = cx - st.u * pxPerCm;
    if (Math.abs(x - ox) < 40) {
      const move = ev => { const mx = (ev.clientX - r.left) * 720 / r.width; st.u = Math.max(8, Math.min(35, Math.round((cx - mx) / pxPerCm * 2) / 2)); st.won = false; const inp = ctl.querySelectorAll('input[type=range]')[1]; if (inp) { inp.value = st.u; inp.dispatchEvent(new Event('input')); } };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    }
  };
  setTheory('<details open><summary>Theory — in one breath</summary><p>Thin lens: <code>1/f = 1/v − 1/u</code> (with u, v as distances from the lens), magnification <code>m = −v/u</code>. v &gt; 0: real, inverted. v &lt; 0: virtual, upright, on your side.</p></details>');
  modeTiles(sim, mode => { st.mode = mode; setTip(sim.tip); loop(); });
  draw();
}

/* ---------- pH & TITRATION ---------- */
function buildTitration(sim) {
  const st = { mode: 'intro', logH: -7, base: 0, won: false };
  function phColor(p) {
    const stops = [[255, 0, 0], [255, 128, 0], [255, 255, 0], [0, 200, 0], [0, 128, 255], [76, 0, 153]];
    const t = Math.max(0, Math.min(14, p)) / 14 * (stops.length - 1), i = Math.floor(t), f = t - i;
    const a = stops[i], b = stops[Math.min(stops.length - 1, i + 1)];
    return 'rgb(' + a.map((v, k) => Math.round(v + (b[k] - v) * f)).join(',') + ')';
  }
  function draw() {
    const c = ctxOf();
    c.fillStyle = '#fffdf4'; c.fillRect(0, 0, 720, 420);
    const pH = st.mode === 'lab' ? ArjunaCalc.titrationPH(25, 0.08, st.base, 0.1) : ArjunaCalc.ph(Math.pow(10, st.logH));
    if (st.mode === 'intro') {
      // beaker with liquid coloured by pH + pH strip — bubbles rise through it
      c.fillStyle = phColor(pH); c.beginPath(); c.moveTo(240, 120); c.lineTo(240, 340); c.lineTo(480, 340); c.lineTo(480, 120); c.closePath(); c.fill();
      const bt = nowSec();
      c.fillStyle = 'rgba(255,255,255,.55)';
      for (let i = 0; i < 6; i++) { const bx2 = 268 + i * 38, by2 = 330 - ((bt * 26 + i * 41) % 190); c.beginPath(); c.arc(bx2, by2, 3 + (i % 3), 0, 7); c.fill(); }
      c.strokeStyle = '#26221a'; c.lineWidth = 3; c.beginPath(); c.moveTo(240, 120); c.lineTo(240, 340); c.lineTo(480, 340); c.lineTo(480, 120); c.stroke();
      c.fillStyle = '#26221a'; c.font = 'bold 28px Georgia'; c.fillText('pH ' + fmt(pH, 2), 300, 250);
      for (let i = 0; i <= 14; i++) { c.fillStyle = phColor(i); c.fillRect(60 + i * 42, 60, 40, 18); c.fillStyle = '#26221a'; c.font = '11px sans-serif'; c.fillText(i, 74 + i * 42, 92); }
      c.fillText('Drag the slider: [H⁺] from 10⁻¹⁴ to 10⁰ mol/L', 60, 380);
      setReadouts([['pH', fmt(pH, 2), ''], ['[H⁺]', '10^' + fmt(st.logH, 1), 'mol/L'], ['pOH', fmt(14 - pH, 2), '']]);
      return;
    }
    // burette
    c.fillStyle = '#bfe3ff'; c.fillRect(120, 30, 26, 180); c.strokeStyle = '#26221a'; c.strokeRect(120, 30, 26, 180);
    const level = 30 + (1 - st.base / 50) * 170;
    c.fillStyle = '#0f766e'; c.fillRect(122, level, 22, 210 - level);
    c.fillStyle = '#26221a'; c.font = '13px sans-serif'; c.fillText('NaOH 0.100 M — ' + fmt(st.base, 1) + ' mL added', 160, 50);
    // flask
    c.fillStyle = phColor(pH); c.beginPath(); c.moveTo(300, 180); c.lineTo(300, 260); c.lineTo(270, 340); c.lineTo(430, 340); c.lineTo(400, 260); c.lineTo(400, 180); c.closePath(); c.fill();
    c.strokeStyle = '#26221a'; c.lineWidth = 2; c.stroke();
    c.fillStyle = '#26221a'; c.font = 'bold 16px sans-serif'; c.fillText('25 mL HCl 0.080 M', 285, 370);
    // pH curve
    c.strokeStyle = '#ddd'; c.strokeRect(470, 60, 220, 220);
    c.strokeStyle = '#c2410c'; c.lineWidth = 2; c.beginPath();
    for (let v = 0; v <= 40; v += 1) { const x = 470 + v / 40 * 220, y = 280 - ArjunaCalc.titrationPH(25, 0.08, v, 0.1) / 14 * 220; v ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.stroke();
    const px = 470 + st.base / 40 * 220, py = 280 - pH / 14 * 220;
    c.fillStyle = '#3949ab'; c.beginPath(); c.arc(px, py, 6, 0, 7); c.fill();
    c.fillStyle = '#26221a'; c.font = '12px sans-serif'; c.fillText('Equivalence: 20.0 mL', 500, 300);
    setReadouts([['pH', fmt(pH, 2), ''], ['Base added', fmt(st.base, 1), 'mL'], ['Equivalence', '20.0', 'mL']]);
    if (Math.abs(st.base - 20) < 0.05 && !st.won) { st.won = true; win(sim, 'Equivalence! 20.0 mL of NaOH, pH exactly 7. The acid is neutralised.'); }
  }
  function loop() { draw(); if (current === sim) raf = requestAnimationFrame(loop); }
  const ctl = document.getElementById('controls');
  const addBtn = (label, ml) => {
    const b = el('button', 'ghost-btn', label); b.style.margin = '4px 4px 4px 0';
    b.addEventListener('click', () => { if (st.mode !== 'lab') { setTip('Switch to Titration Lab mode first — tap the tile above.'); return; } st.base = Math.min(40, st.base + ml); st.won = false; const inp = ctl.querySelectorAll('input[type=range]')[1]; if (inp) { inp.value = st.base; inp.dispatchEvent(new Event('input')); } });
    return b;
  };
  ctl.appendChild(sliderRow('[H⁺] (log scale)', -14, 0, 0.5, -7, '', v => { st.logH = v; }));
  const row = el('div', ''); row.appendChild(addBtn('+1 mL base', 1)); row.appendChild(addBtn('+5 mL base', 5)); ctl.appendChild(row);
  ctl.appendChild(sliderRow('Base added (lab)', 0, 40, 0.5, 0, 'mL', v => { st.base = v; st.won = false; }));
  document.getElementById('btn-play').textContent = '▶ Drip';
  document.getElementById('btn-play').onclick = () => { if (st.mode === 'lab') { st.base = Math.min(40, st.base + 1); const inp = ctl.querySelectorAll('input[type=range]')[1]; if (inp) { inp.value = st.base; inp.dispatchEvent(new Event('input')); } } };
  document.getElementById('btn-reset').onclick = () => { st.base = 0; st.won = false; document.getElementById('winbox').classList.remove('show'); };
  document.getElementById('btn-challenge').onclick = () => { setTip('Challenge: stop at 20.0 mL, pH 7. Hint: moles acid = 25 mL × 0.080 M = 0.0020 mol, so base needed = 0.0020 ÷ 0.100 M = 20 mL. Add 1 mL at a time near the jump!'); };
  setTheory('<details open><summary>Theory — in one breath</summary><p><code>pH = −log₁₀[H⁺]</code>. In this titration, 25 mL of 0.080 M HCl needs 20.0 mL of 0.100 M NaOH to neutralise — that is the equivalence point, pH 7. Before it the solution is acidic, after it, basic.</p></details>');
  modeTiles(sim, mode => { st.mode = mode; setTip(sim.tip); loop(); });
  draw();
}

/* ---------- QUADRATIC ---------- */
function buildQuadratic(sim) {
  const st = { a: 1, b: -1, c: -6, won: false };
  function draw() {
    const c = ctxOf(), W = 720, H = 420, ox = 360, oy = 210, s = 30;
    c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H);
    c.strokeStyle = '#e0d9c0'; c.beginPath();
    for (let x = 0; x <= W; x += s) { c.moveTo(x, 0); c.lineTo(x, H); }
    for (let y = 0; y <= H; y += s) { c.moveTo(0, y); c.lineTo(W, y); }
    c.stroke();
    c.strokeStyle = '#26221a'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, oy); c.lineTo(W, oy); c.moveTo(ox, 0); c.lineTo(ox, H); c.stroke();
    const q = ArjunaCalc.quadratic(st.a, st.b, st.c);
    c.strokeStyle = '#b45309'; c.lineWidth = 3; c.beginPath();
    for (let px = 0; px <= W; px += 4) { const x = (px - ox) / s, y = st.a * x * x + st.b * x + st.c; const py = oy - y * s; px === 0 ? c.moveTo(px, py) : c.lineTo(px, py); }
    c.stroke();
    q.roots.forEach(r => { c.fillStyle = '#2e7d32'; c.beginPath(); c.arc(ox + r * s, oy, 7, 0, 7); c.fill(); c.fillStyle = '#26221a'; c.font = '12px sans-serif'; c.fillText('x = ' + fmt(r, 2), ox + r * s - 16, oy + 22); });
    c.fillStyle = '#c2410c'; c.beginPath(); c.arc(ox + q.vx * s, oy - q.vy * s, 7, 0, 7); c.fill();
    c.fillStyle = '#26221a'; c.font = '13px sans-serif'; c.fillText('Vertex (' + fmt(q.vx, 2) + ', ' + fmt(q.vy, 2) + ')', ox + q.vx * s + 10, oy - q.vy * s);
    setReadouts([['Roots', q.roots.length ? q.roots.map(r => fmt(r, 2)).join(', ') : 'none (real)', ''], ['Vertex', '(' + fmt(q.vx, 2) + ', ' + fmt(q.vy, 2) + ')', ''], ['Discriminant', fmt(q.d, 2), '']]);
    if (q.roots.length === 2 && Math.abs(q.roots[0] + 2) < 0.05 && Math.abs(q.roots[1] - 3) < 0.05 && !st.won) { st.won = true; win(sim, 'Roots −2 and 3! That is y = (x + 2)(x − 3) = x² − x − 6.'); }
  }
  function loop() { draw(); if (current === sim) raf = requestAnimationFrame(loop); }
  const ctl = document.getElementById('controls');
  ctl.appendChild(sliderRow('a', -3, 3, 0.1, st.a, '', v => { st.a = v || 0.1; st.won = false; }));
  ctl.appendChild(sliderRow('b', -6, 6, 0.5, st.b, '', v => { st.b = v; st.won = false; }));
  ctl.appendChild(sliderRow('c', -8, 8, 0.5, st.c, '', v => { st.c = v; st.won = false; }));
  document.getElementById('btn-play').textContent = '▶ Plot';
  document.getElementById('btn-play').onclick = () => setTip('Plotted! Drag a to flip the parabola, c to slide it up and down. Roots appear where the curve crosses the x-axis.');
  document.getElementById('btn-reset').onclick = () => { st.a = 1; st.b = -1; st.c = -6; st.won = false; document.getElementById('winbox').classList.remove('show'); };
  document.getElementById('btn-challenge').onclick = () => { setTip('Challenge: roots −2 and 3. Hint: (x + 2)(x − 3) expands to x² − x − 6. So a = 1, b = −1, c = −6.'); };
  setTheory('<details open><summary>Theory — in one breath</summary><p><code>y = ax² + bx + c</code>, discriminant <code>Δ = b² − 4ac</code>, vertex at <code>x = −b/2a</code>. Δ &gt; 0: two real roots. Δ = 0: one. Δ &lt; 0: none (real).</p></details>');
  modeTiles(sim, mode => { setTip(sim.tip); loop(); });
  draw();
}

/* ---------- UNIT CIRCLE ---------- */
function buildUnitCircle(sim) {
  const st = { deg: 45, won: false };
  function draw() {
    const c = ctxOf(), cx = 260, cy = 210, R = 130;
    c.fillStyle = '#fffdf4'; c.fillRect(0, 0, 720, 420);
    c.strokeStyle = '#b45309'; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = '#ddd'; c.beginPath(); c.moveTo(cx - R - 20, cy); c.lineTo(cx + R + 20, cy); c.moveTo(cx, cy - R - 20); c.lineTo(cx, cy + R + 20); c.stroke();
    const u = ArjunaCalc.unitCircle(st.deg), th = st.deg * Math.PI / 180;
    const px = cx + u.cos * R, py = cy - u.sin * R;
    c.strokeStyle = '#3949ab'; c.lineWidth = 3; c.beginPath(); c.moveTo(cx, cy); c.lineTo(px, py); c.stroke();
    // sin (green vertical), cos (teal horizontal)
    c.strokeStyle = '#2e7d32'; c.beginPath(); c.moveTo(px, py); c.lineTo(px, cy); c.stroke();
    c.strokeStyle = '#0f766e'; c.beginPath(); c.moveTo(cx, cy); c.lineTo(px, cy); c.stroke();
    c.fillStyle = '#c2410c'; c.beginPath(); c.arc(px, py, 9, 0, 7); c.fill();
    // ghost points trail behind the moving point, so the spin leaves a trace
    for (let k = 1; k <= 3; k++) { const gd = (st.deg - k * 9) * Math.PI / 180; c.fillStyle = 'rgba(194,65,12,' + (0.3 - k * 0.08) + ')'; c.beginPath(); c.arc(cx + Math.cos(gd) * R, cy - Math.sin(gd) * R, 6 - k, 0, 7); c.fill(); }
    drawShadow(c, px, cy + R + 18, 10);
    c.fillStyle = '#26221a'; c.font = 'bold 15px Georgia'; c.fillText('θ = ' + fmt(st.deg, 0) + '°', cx - 40, cy + R + 30);
    // bars on the right + sine wave
    const bx = 460;
    c.fillStyle = '#26221a'; c.font = '13px sans-serif'; c.fillText('sin θ', bx, 90); c.fillText('cos θ', bx, 170); c.fillText('tan θ', bx, 250);
    c.fillStyle = '#eee'; c.fillRect(bx + 60, 70, 160, 18); c.fillRect(bx + 60, 150, 160, 18); c.fillRect(bx + 60, 230, 160, 18);
    c.fillStyle = '#2e7d32'; c.fillRect(bx + 60, 70, Math.max(0, u.sin) * 160, 18);
    c.fillStyle = '#0f766e'; c.fillRect(bx + 60, 150, Math.max(0, u.cos) * 160, 18);
    c.fillStyle = '#b45309'; c.fillRect(bx + 60, 230, Math.min(160, Math.max(0, u.tan)) * 40, 18);
    c.strokeStyle = '#2e7d32'; c.beginPath();
    for (let d = 0; d <= 360; d += 5) { const x = 460 + d / 360 * 200, y = 340 - Math.sin(d * Math.PI / 180) * 40; d ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.stroke();
    c.fillStyle = '#c2410c'; c.beginPath(); c.arc(460 + st.deg / 360 * 200, 340 - u.sin * 40, 5, 0, 7); c.fill();
    setReadouts([['sin θ', fmt(u.sin, 3), ''], ['cos θ', fmt(u.cos, 3), ''], ['tan θ', Math.abs(u.tan) > 20 ? '∞' : fmt(u.tan, 3), ''], ['Angle', fmt(st.deg, 0), '°']]);
    if (Math.abs(u.sin - u.cos) < 0.01 && !st.won) { st.won = true; win(sim, 'sin θ = cos θ at ' + fmt(st.deg, 0) + '°! That happens at 45° and 225°.'); }
  }
  function loop() { draw(); if (current === sim) raf = requestAnimationFrame(loop); }
  const ctl = document.getElementById('controls');
  ctl.appendChild(sliderRow('Angle θ', 0, 360, 1, st.deg, '°', v => { st.deg = v; st.won = false; }));
  document.getElementById('btn-play').textContent = '▶ Spin';
  let spinning = false;
  document.getElementById('btn-play').onclick = () => { spinning = !spinning; document.getElementById('btn-play').textContent = spinning ? '⏸ Stop' : '▶ Spin'; if (spinning) { const spin = () => { if (!spinning || current !== sim) return; st.deg = (st.deg + 1) % 360; const inp = ctl.querySelector('input[type=range]'); if (inp) { inp.value = st.deg; inp.dispatchEvent(new Event('input')); } setTimeout(spin, 30); }; spin(); } };
  document.getElementById('btn-reset').onclick = () => { st.deg = 45; st.won = false; spinning = false; document.getElementById('winbox').classList.remove('show'); };
  document.getElementById('btn-challenge').onclick = () => { setTip('Challenge: sin θ = cos θ. Hint: that means tan θ = 1. Where is tan 1? Drag to 45°!'); };
  canvas().onpointerdown = e => {
    const r = canvas().getBoundingClientRect(), x = (e.clientX - r.left) * 720 / r.width, y = (e.clientY - r.top) * 420 / r.height;
    if (Math.hypot(x - 260, y - 210) < 160) {
      const move = ev => { const mx = (ev.clientX - r.left) * 720 / r.width, my = (ev.clientY - r.top) * 420 / r.height; let d = Math.atan2(210 - my, mx - 260) * 180 / Math.PI; if (d < 0) d += 360; st.deg = Math.round(d); st.won = false; const inp = ctl.querySelector('input[type=range]'); if (inp) { inp.value = st.deg; inp.dispatchEvent(new Event('input')); } };
      // on release the angle snaps to the nearest 5° with a smooth glide
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up);
        const snapped = Math.round(st.deg / 5) * 5 % 360;
        const inp = ctl.querySelector('input[type=range]'), out = ctl.querySelector('output');
        if (inp && out && snapped !== st.deg) glideTo(inp, out, snapped, '°', v => { st.deg = v; st.won = false; });
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    }
  };
  setTheory('<details open><summary>Theory — in one breath</summary><p>On a circle of radius 1, the point at angle θ is (cos θ, sin θ), and tan θ = sin θ / cos θ. At 45°, sin = cos = √2/2 ≈ 0.707.</p></details>');
  modeTiles(sim, mode => { setTip(sim.tip); loop(); });
  draw();
}


/* ---------- v5: generic concept labs ----------
   One small framework powers the new concept sims: each sim is data — live
   controls, a correct compute() and a small plot() — so a whole chapter can
   become a working sim instead of a dead link. Every one has real equations,
   live numbers and a challenge checked against the actual result. */
function plotGraph(c, fn, x0, x1, y0, y1, col) {
  const X0 = 60, Y0 = 40, X1 = 660, Y1 = 340;
  c.strokeStyle = '#ddd'; c.lineWidth = 1; c.beginPath(); c.moveTo(X0, Y1); c.lineTo(X1, Y1); c.moveTo(X0, Y0); c.lineTo(X0, Y1); c.stroke();
  c.strokeStyle = col || '#b45309'; c.lineWidth = 3; c.beginPath();
  let started = false;
  for (let px = X0; px <= X1; px += 4) { const x = x0 + (px - X0) / (X1 - X0) * (x1 - x0); const y = fn(x); const py = Y1 - (y - y0) / (y1 - y0) * (Y1 - Y0); if (py < Y0 - 60 || py > Y1 + 60) { started = false; continue; } if (!started) { c.moveTo(px, py); started = true; } else c.lineTo(px, py); }
  c.stroke(); c.lineWidth = 1;
  c.fillStyle = '#26221a'; c.font = '12px sans-serif'; c.fillText(fmt(x0, 1), X0, Y1 + 18); c.fillText(fmt(x1, 1), X1 - 34, Y1 + 18); c.fillText(fmt(y1, 1), 8, Y0 + 12);
}
function bars(c, items, maxV) {
  const X0 = 80, Y1 = 330, slot = (660 - X0) / items.length, bw = Math.min(70, slot * 0.6);
  items.forEach(function (it, i) {
    const x = X0 + i * slot + (slot - bw) / 2, h = Math.max(2, Math.min(260, it[1] / maxV * 260));
    c.fillStyle = '#eee'; c.fillRect(x, Y1 - 260, bw, 260);
    c.fillStyle = it[2] || '#3949ab'; c.fillRect(x, Y1 - h, bw, h);
    c.fillStyle = '#26221a'; c.font = 'bold 13px sans-serif'; c.textAlign = 'center'; c.fillText(fmt(it[1], 2), x + bw / 2, Y1 - h - 8); c.font = '12px sans-serif'; c.fillText(it[0], x + bw / 2, Y1 + 18); c.textAlign = 'left';
  });
}
const PLANETS = [
  { name: 'Earth', g: 9.8, R: 6371 }, { name: 'Moon', g: 1.62, R: 1737 },
  { name: 'Mars', g: 3.71, R: 3389 }, { name: 'Jupiter', g: 24.79, R: 69911 }
];
const GENERIC_SIMS = [
{ id: 'kinematics', title: 'Kinematics — Motion in a Line', subject: 'physics', grade: 'Class 9 · 11 · JEE', guide: 'kabir',
  blurb: 'A car speeds up with constant acceleration. v = u + at, s = ut + ½at² — watch the car and the numbers move together.',
  challenge: 'Reach exactly v = 20 m/s.', tip: 'Change u, a or t. The car’s position is s = ut + ½at² — the graph is a straight v–t line.',
  theory: 'v = u + at, s = ut + ½at², v² = u² + 2as. With constant acceleration the v–t graph is a straight line and its slope is a.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Drive the car.' }, { k: 'lab', label: 'Lab', desc: 'v–t graph and equations.' }],
  controls: [{ k: 'u', label: 'Initial velocity u', min: 0, max: 20, step: 1, val: 5, unit: 'm/s' }, { k: 'a', label: 'Acceleration a', min: -2, max: 5, step: 0.5, val: 2, unit: 'm/s²' }, { k: 't', label: 'Time t', min: 0, max: 10, step: 0.5, val: 5, unit: 's' }],
  compute: function (s) { const v = s.u + s.a * s.t, d = s.u * s.t + 0.5 * s.a * s.t * s.t; return { readouts: [['Final velocity', fmt(v), 'm/s'], ['Distance', fmt(d), 'm'], ['v² − u²', fmt(v * v - s.u * s.u), ''], ['2as', fmt(2 * s.a * d), '']], win: Math.abs(v - 20) < 0.05, winMsg: 'v = 20 m/s exactly! v = u + at works.' }; },
  plot: function (c, s, W, H, t) { const v = s.u + s.a * s.t, d = Math.max(0, s.u * s.t + 0.5 * s.a * s.t * s.t); c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H); c.strokeStyle = '#ddd'; c.beginPath(); c.moveTo(60, 130); c.lineTo(660, 130); c.moveTo(60, 40); c.lineTo(60, 130); c.stroke(); c.strokeStyle = '#3949ab'; c.lineWidth = 3; c.beginPath(); for (let px = 60; px <= 660; px += 4) { const tt = (px - 60) / 600 * 10, vv = s.u + s.a * tt, py = 130 - vv / Math.max(25, s.u + s.a * 10) * 80; px === 60 ? c.moveTo(px, py) : c.lineTo(px, py); } c.stroke(); c.fillStyle = '#26221a'; c.font = '12px sans-serif'; c.fillText('v–t graph (slope = a)', 60, 30); c.fillStyle = '#4caf50'; c.fillRect(0, 260, W, 60); const x = 60 + Math.min(560, d * 3.2); c.fillStyle = '#c2410c'; c.fillRect(x, 220, 70, 34); c.fillStyle = '#26221a'; c.beginPath(); c.arc(x + 16, 258, 10, 0, 7); c.arc(x + 54, 258, 10, 0, 7); c.fill(); c.fillStyle = '#26221a'; c.font = '14px sans-serif'; c.fillText('Car: s = ' + fmt(d) + ' m, v = ' + fmt(v) + ' m/s', 60, 300); } },
{ id: 'force', title: 'Laws of Motion — Force & Friction', subject: 'physics', grade: 'Class 9 · 11 · JEE', guide: 'kabir',
  blurb: 'Push a block. Friction fights back. Only the net force accelerates it: F_net = F − μmg, a = F_net / m.',
  challenge: 'Get acceleration exactly 4 m/s².', tip: 'More push helps, but more mass or more friction eats it. Try F = 25 N, m = 5 kg, μ = 0.1: net = 25 − 4.9 = 20.1 N, a ≈ 4 m/s².',
  theory: 'F = ma. Friction f = μN = μmg opposes motion. Net force F_net = F − f, so a = (F − μmg) / m.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Push the block.' }, { k: 'lab', label: 'Lab', desc: 'Force arrows and numbers.' }],
  controls: [{ k: 'F', label: 'Applied force F', min: 0, max: 100, step: 1, val: 40, unit: 'N' }, { k: 'm', label: 'Mass m', min: 1, max: 10, step: 0.5, val: 5, unit: 'kg' }, { k: 'mu', label: 'Friction μ', min: 0, max: 0.5, step: 0.05, val: 0.1, unit: '' }],
  compute: function (s) { const fr = s.mu * s.m * 9.8, net = Math.max(0, s.F - fr), a = net / s.m; return { readouts: [['Friction', fmt(fr, 1), 'N'], ['Net force', fmt(net, 1), 'N'], ['Acceleration', fmt(a), 'm/s²'], ['Weight', fmt(s.m * 9.8, 1), 'N']], win: Math.abs(a - 4) < 0.05, winMsg: 'a = 4 m/s²! Net force divided by mass — Newton’s second law.' }; },
  plot: function (c, s, W, H, t) { c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H); const fr = s.mu * s.m * 9.8, net = Math.max(0, s.F - fr); c.fillStyle = '#4caf50'; c.fillRect(0, 300, W, 60); c.fillStyle = '#3949ab'; c.fillRect(280, 220, 140, 80); c.fillStyle = '#fff'; c.font = 'bold 16px sans-serif'; c.fillText(s.m + ' kg', 320, 268); c.strokeStyle = '#2e7d32'; c.lineWidth = 5; c.beginPath(); c.moveTo(420, 260); c.lineTo(420 + Math.min(160, s.F * 1.6), 260); c.stroke(); c.fillStyle = '#2e7d32'; c.font = '13px sans-serif'; c.fillText('F = ' + s.F + ' N →', 420, 240); c.strokeStyle = '#b3261e'; c.beginPath(); c.moveTo(280, 260); c.lineTo(280 - Math.min(120, fr * 2), 260); c.stroke(); c.fillStyle = '#b3261e'; c.fillText('← friction ' + fmt(fr, 1) + ' N', 120, 240); c.fillStyle = '#26221a'; c.font = '14px sans-serif'; c.fillText('Net force ' + fmt(net, 1) + ' N → a = ' + fmt(net / s.m) + ' m/s²', 60, 340); } },
{ id: 'workenergy', title: 'Work, Energy & Power', subject: 'physics', grade: 'Class 9 · 11', guide: 'kabir',
  blurb: 'Kinetic and potential energy trade places. KE = ½mv², PE = mgh, work = force × distance.',
  challenge: 'Make kinetic energy exactly 250 J.', tip: 'KE = ½mv² — doubling v quadruples KE. Try m = 5 kg, v = 10 m/s.',
  theory: 'KE = ½mv², PE = mgh, W = F·s, P = W/t. Energy is conserved: KE + PE stays constant as a ball falls.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Energy bars.' }, { k: 'lab', label: 'Lab', desc: 'Work and power.' }],
  controls: [{ k: 'm', label: 'Mass m', min: 1, max: 10, step: 0.5, val: 5, unit: 'kg' }, { k: 'v', label: 'Speed v', min: 0, max: 20, step: 1, val: 10, unit: 'm/s' }, { k: 'h', label: 'Height h', min: 0, max: 10, step: 0.5, val: 5, unit: 'm' }],
  compute: function (s) { const KE = 0.5 * s.m * s.v * s.v, PE = s.m * 9.8 * s.h; return { readouts: [['Kinetic energy', fmt(KE, 1), 'J'], ['Potential energy', fmt(PE, 1), 'J'], ['Total energy', fmt(KE + PE, 1), 'J'], ['Momentum', fmt(s.m * s.v, 1), 'kg·m/s']], win: Math.abs(KE - 250) < 1, winMsg: 'KE = 250 J exactly! ½ × 5 × 10² = 250 J.' }; },
  plot: function (c, s, W, H, t) { const KE = 0.5 * s.m * s.v * s.v, PE = s.m * 9.8 * s.h, mx = Math.max(500, KE + PE); bars(c, [['KE', KE, '#2e7d32'], ['PE', PE, '#3949ab'], ['Total', KE + PE, '#b45309']], mx); c.fillStyle = '#26221a'; c.font = '14px sans-serif'; c.fillText('KE = ½mv² grows with v² — double the speed, four times the energy.', 60, 380); } },
{ id: 'gravitation', title: 'Gravitation & Orbits', subject: 'physics', grade: 'Class 9 · 11 · JEE', guide: 'kabir',
  blurb: 'Gravity weakens with distance: g = GM/r². Put a satellite in orbit — v = √(GM/r), escape velocity is √2 times that.',
  challenge: 'Find an orbit speed of exactly 7.9 km/s around Earth.', tip: 'At r = 1 Earth radius, v = √(gR) = 7.9 km/s. That is the first cosmic velocity.',
  theory: 'g(r) = GM/r², orbital speed v = √(GM/r), escape speed v_esc = √(2GM/r) = √2 · v_orb.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Orbit a planet.' }, { k: 'lab', label: 'Lab', desc: 'g vs distance.' }],
  controls: [{ k: 'planet', label: 'Planet', type: 'select', options: [['Earth', '0'], ['Moon', '1'], ['Mars', '2'], ['Jupiter', '3']], val: '0' }, { k: 'r', label: 'Orbit radius (planet radii)', min: 1, max: 10, step: 0.5, val: 1, unit: 'R' }],
  compute: function (s) { const pl = PLANETS[parseInt(s.planet, 10) || 0], g = pl.g / (s.r * s.r), vorb = Math.sqrt(pl.g * pl.R * 1000 / s.r) / 1000, vesc = vorb * Math.SQRT2; return { readouts: [['g at orbit', fmt(g, 2), 'm/s²'], ['Orbit speed', fmt(vorb, 2), 'km/s'], ['Escape speed', fmt(vesc, 2), 'km/s'], ['Planet', pl.name, '']], win: Math.abs(vorb - 7.9) < 0.05 && pl.name === 'Earth', winMsg: '7.9 km/s — the first cosmic velocity around Earth!' }; },
  plot: function (c, s, W, H, t) { const pl = PLANETS[parseInt(s.planet, 10) || 0]; c.fillStyle = '#0b1026'; c.fillRect(0, 0, W, H); const cx = 360, cy = 210, pr = 60; c.fillStyle = '#7ec8f7'; c.beginPath(); c.arc(cx, cy, pr, 0, 7); c.fill(); c.fillStyle = '#4caf50'; c.beginPath(); c.arc(cx - 18, cy - 10, 18, 0, 7); c.fill(); c.strokeStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.arc(cx, cy, pr + s.r * 14, 0, 7); c.stroke(); const ang = t * 0.8; const sx = cx + Math.cos(ang) * (pr + s.r * 14), sy = cy + Math.sin(ang) * (pr + s.r * 14); c.fillStyle = '#ffd54f'; c.beginPath(); c.arc(sx, sy, 8, 0, 7); c.fill(); c.fillStyle = '#fff'; c.font = '14px sans-serif'; c.fillText(pl.name + ' — g at this orbit: ' + fmt(pl.g / (s.r * s.r), 2) + ' m/s²', 60, 40); c.fillText('Orbit radius ' + s.r + ' R — further out, weaker gravity, slower orbit.', 60, 390); } },
{ id: 'thermo', title: 'Thermodynamics — Ideal Gas', subject: 'physics', grade: 'Class 11 · JEE', guide: 'priya',
  blurb: 'Heat a gas and its particles run faster and push harder: PV = nRT. Watch pressure rise with temperature.',
  challenge: 'Make the pressure exactly 2 atm.', tip: 'P = nRT/V. Try n = 1 mol, T = 290 K, V = 12 L: P = 0.0821×290/12 ≈ 1.98 atm.',
  theory: 'PV = nRT (R = 0.0821 L·atm/mol·K). At fixed volume, pressure is proportional to absolute temperature (Kelvin!).',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Gas particles.' }, { k: 'lab', label: 'Lab', desc: 'P–V–T numbers.' }],
  controls: [{ k: 'n', label: 'Moles n', min: 0.5, max: 2, step: 0.1, val: 1, unit: 'mol' }, { k: 'T', label: 'Temperature T', min: 200, max: 600, step: 10, val: 300, unit: 'K' }, { k: 'V', label: 'Volume V', min: 1, max: 12, step: 0.5, val: 12, unit: 'L' }],
  compute: function (s) { const P = s.n * 0.0821 * s.T / s.V; return { readouts: [['Pressure', fmt(P, 2), 'atm'], ['nRT', fmt(s.n * 0.0821 * s.T, 1), 'L·atm'], ['Volume', fmt(s.V, 1), 'L'], ['Temperature', fmt(s.T), 'K']], win: Math.abs(P - 2) < 0.02, winMsg: 'P = 2 atm! PV = nRT, exactly as the gas law says.' }; },
  plot: function (c, s, W, H, t) { c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H); c.strokeStyle = '#26221a'; c.lineWidth = 3; c.strokeRect(120, 60, 480, 260); const n = Math.round(s.n * 20), sp = Math.sqrt(s.T / 300) * 2.2; for (let i = 0; i < n; i++) { const x = 140 + ((i * 97 + t * sp * (40 + i * 13)) % 440), y = 80 + ((i * 53 + t * sp * (30 + i * 7)) % 220); c.fillStyle = '#c2410c'; c.beginPath(); c.arc(x, y, 7, 0, 7); c.fill(); } c.fillStyle = '#26221a'; c.font = '14px sans-serif'; c.fillText('Particles move faster when T rises — that is what pressure is.', 120, 350); } },
{ id: 'waves', title: 'Waves — Sound & Light', subject: 'physics', grade: 'Class 9 · 11', guide: 'kabir',
  blurb: 'A wave carries energy, not matter: v = fλ. Change frequency or speed and watch the wavelength stretch.',
  challenge: 'Make the wavelength exactly 10 m.', tip: 'λ = v/f. Try v = 20 m/s and f = 2 Hz.',
  theory: 'v = fλ. Frequency is how many waves pass per second; wavelength is the distance between two crests.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Watch the wave travel.' }, { k: 'lab', label: 'Lab', desc: 'v, f and λ.' }],
  controls: [{ k: 'f', label: 'Frequency f', min: 1, max: 10, step: 0.5, val: 2, unit: 'Hz' }, { k: 'v', label: 'Wave speed v', min: 10, max: 100, step: 5, val: 20, unit: 'm/s' }, { k: 'A', label: 'Amplitude A', min: 1, max: 5, step: 0.5, val: 2, unit: '' }],
  compute: function (s) { const lam = s.v / s.f; return { readouts: [['Wavelength λ', fmt(lam, 1), 'm'], ['Period', fmt(1 / s.f, 2), 's'], ['Speed', fmt(s.v), 'm/s'], ['Frequency', fmt(s.f, 1), 'Hz']], win: Math.abs(lam - 10) < 0.05, winMsg: 'λ = 10 m! v/f = 20/2 = 10 m.' }; },
  plot: function (c, s, W, H, t) { const lam = s.v / s.f; c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H); c.strokeStyle = '#3949ab'; c.lineWidth = 3; c.beginPath(); for (let x = 60; x <= 660; x += 4) { const y = 210 - s.A * 30 * Math.sin(2 * Math.PI * ((x - 60) / 600 * 60 / lam) - t * s.f * 2 * Math.PI * 0.5); x === 60 ? c.moveTo(x, y) : c.lineTo(x, y); } c.stroke(); c.strokeStyle = '#b3261e'; c.beginPath(); c.moveTo(60, 210); c.lineTo(60 + lam * 10, 210); c.stroke(); c.fillStyle = '#b3261e'; c.font = '13px sans-serif'; c.fillText('λ = ' + fmt(lam, 1) + ' m', 60, 190); c.fillStyle = '#26221a'; c.fillText('One full wave — crest to crest — is one wavelength.', 60, 380); } },
{ id: 'electrostatics', title: 'Electrostatics — Coulomb’s Law', subject: 'physics', grade: 'Class 12 · JEE', guide: 'kabir',
  blurb: 'Like charges repel, opposite attract: F = k·q₁q₂/r². Double a charge, double the force; double the distance, quarter it.',
  challenge: 'Get the force exactly 0.9 N.', tip: 'Try q₁ = 5 μC, q₂ = 5 μC, r = 0.5 m. F = 9×10⁹ × 25×10⁻¹² / 0.25.',
  theory: 'F = (1/4πε₀)·q₁q₂/r², with 1/4πε₀ = 9×10⁹ N·m²/C². Force falls as 1/r² — the inverse-square law.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Two charges.' }, { k: 'lab', label: 'Lab', desc: 'Force vs distance.' }],
  controls: [{ k: 'q1', label: 'Charge q₁', min: 1, max: 10, step: 1, val: 4, unit: 'μC' }, { k: 'q2', label: 'Charge q₂', min: 1, max: 10, step: 1, val: 6, unit: 'μC' }, { k: 'r', label: 'Distance r', min: 0.1, max: 1, step: 0.05, val: 0.4, unit: 'm' }],
  compute: function (s) { const F = 8.99e9 * s.q1 * 1e-6 * s.q2 * 1e-6 / (s.r * s.r); return { readouts: [['Force', fmt(F, 2), 'N'], ['q₁q₂', fmt(s.q1 * s.q2), 'μC²'], ['Distance', fmt(s.r, 2), 'm'], ['1/r²', fmt(1 / (s.r * s.r), 1), '']], win: Math.abs(F - 0.9) < 0.02, winMsg: 'F = 0.9 N! Coulomb’s law, exactly.' }; },
  plot: function (c, s, W, H, t) { const F = 8.99e9 * s.q1 * 1e-6 * s.q2 * 1e-6 / (s.r * s.r); c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H); const x1 = 220, x2 = 220 + s.r * 300; c.fillStyle = '#c2410c'; c.beginPath(); c.arc(x1, 210, 26, 0, 7); c.fill(); c.beginPath(); c.arc(x2, 210, 26, 0, 7); c.fill(); c.fillStyle = '#fff'; c.font = 'bold 20px sans-serif'; c.fillText('+', x1 - 7, 217); c.fillText('+', x2 - 7, 217); c.strokeStyle = '#2e7d32'; c.lineWidth = 4; c.beginPath(); c.moveTo(x1 - 40, 210); c.lineTo(x1 - 40 - Math.min(90, F * 40), 210); c.moveTo(x2 + 40, 210); c.lineTo(x2 + 40 + Math.min(90, F * 40), 210); c.stroke(); c.fillStyle = '#26221a'; c.font = '14px sans-serif'; c.fillText('Repulsion: F = ' + fmt(F, 2) + ' N — like charges push apart.', 60, 340); } },
{ id: 'magnetism', title: 'Magnetism — Field of a Wire', subject: 'physics', grade: 'Class 12 · JEE', guide: 'kabir',
  blurb: 'Current makes a magnetic field that circles the wire: B = μ₀I/2πr. More current, stronger field; further away, weaker.',
  challenge: 'Make the field exactly 10 μT.', tip: 'B = μ₀I/2πr. Try I = 5 A at r = 10 cm.',
  theory: 'B = μ₀I / 2πr, μ₀ = 4π×10⁻⁷ T·m/A. Field circles the wire — right-hand rule: thumb along current, fingers curl along B.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Field circles.' }, { k: 'lab', label: 'Lab', desc: 'B vs I and r.' }],
  controls: [{ k: 'I', label: 'Current I', min: 0, max: 10, step: 0.5, val: 4, unit: 'A' }, { k: 'r', label: 'Distance r', min: 1, max: 10, step: 0.5, val: 5, unit: 'cm' }],
  compute: function (s) { const B = 4 * Math.PI * 1e-7 * s.I / (2 * Math.PI * s.r / 100) * 1e6; return { readouts: [['Magnetic field', fmt(B, 1), 'μT'], ['Current', fmt(s.I, 1), 'A'], ['Distance', fmt(s.r, 1), 'cm'], ['μ₀I/2πr', fmt(B, 1), 'μT']], win: Math.abs(B - 10) < 0.2, winMsg: 'B = 10 μT! The field of a straight wire, exactly.' }; },
  plot: function (c, s, W, H, t) { const cx = 360, cy = 210; c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H); c.strokeStyle = '#3949ab'; c.lineWidth = 2; for (let k = 1; k <= 3; k++) { c.beginPath(); c.arc(cx, cy, k * 45, 0, 7); c.stroke(); const a = t * 0.5 + k; c.fillStyle = '#3949ab'; c.beginPath(); c.arc(cx + Math.cos(a) * k * 45, cy + Math.sin(a) * k * 45, 5, 0, 7); c.fill(); } c.fillStyle = '#c2410c'; c.beginPath(); c.arc(cx, cy, 18, 0, 7); c.fill(); c.fillStyle = '#fff'; c.font = 'bold 16px sans-serif'; c.fillText('•', cx - 4, cy + 6); c.fillStyle = '#26221a'; c.font = '14px sans-serif'; c.fillText('Current out of the page (•) — field circles it, anticlockwise.', 60, 380); } },
{ id: 'mirror', title: 'Spherical Mirrors', subject: 'physics', grade: 'Class 10 · 12', guide: 'arjun',
  blurb: 'A concave mirror focuses light: 1/f = 1/v + 1/u, m = −v/u. Drag the object and watch the image flip.',
  challenge: 'Make a real image with |m| = 2.', tip: 'Try f = 10 cm, u = 15 cm — then v = 30 cm and m = −2.',
  theory: 'Mirror formula: 1/f = 1/v + 1/u, magnification m = −v/u. v > 0: real, inverted, in front of the mirror.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'One mirror, one object.' }, { k: 'lab', label: 'Lab', desc: 'Mirror formula.' }],
  controls: [{ k: 'f', label: 'Focal length f', min: 5, max: 20, step: 0.5, val: 10, unit: 'cm' }, { k: 'u', label: 'Object distance u', min: 8, max: 35, step: 0.5, val: 25, unit: 'cm' }],
  compute: function (s) { const v = 1 / (1 / s.f - 1 / s.u), m = -v / s.u; return { readouts: [['Image distance', fmt(v, 1), 'cm'], ['Magnification', fmt(m, 2), '×'], ['Object distance', fmt(s.u, 1), 'cm'], ['Focal length', fmt(s.f, 1), 'cm']], win: Math.abs(Math.abs(m) - 2) < 0.05 && v > 0, winMsg: 'Magnification exactly 2× — a real, inverted image!' }; },
  plot: function (c, s, W, H, t) { const v = 1 / (1 / s.f - 1 / s.u), m = -v / s.u; const cx = 480, axis = 260, px = 9; c.fillStyle = '#eef4ff'; c.fillRect(0, 0, W, H); c.strokeStyle = '#26221a'; c.beginPath(); c.moveTo(20, axis); c.lineTo(700, axis); c.stroke(); c.strokeStyle = '#3949ab'; c.lineWidth = 5; c.beginPath(); c.arc(cx + 90, axis, 90, Math.PI * 0.6, Math.PI * 1.4); c.stroke(); c.fillStyle = '#26221a'; c.font = '13px sans-serif'; c.fillText('Concave mirror', cx - 40, axis - 110); const ox = cx - s.u * px, oh = 48; c.strokeStyle = '#c2410c'; c.lineWidth = 4; c.beginPath(); c.moveTo(ox, axis); c.lineTo(ox, axis - oh); c.stroke(); const ix = cx - v * px, iy = axis - m * oh; c.strokeStyle = '#2e7d32'; c.lineWidth = 3; c.beginPath(); c.moveTo(ix, axis); c.lineTo(ix, iy); c.stroke(); c.fillStyle = '#26221a'; c.fillText(v > 0 ? 'Real image, inverted' : 'Virtual image', Math.max(20, Math.min(600, ix - 40)), iy - 10); } },
{ id: 'shmspring', title: 'SHM — Spring & Mass', subject: 'physics', grade: 'Class 11 · JEE', guide: 'kabir',
  blurb: 'A mass on a spring oscillates: T = 2π√(m/k). Heavier mass or softer spring, slower swing.',
  challenge: 'Make the period exactly 2.0 s.', tip: 'T = 2π√(m/k). Try m = 1 kg, k = 10 N/m — T = 1.99 s, then fine-tune.',
  theory: 'T = 2π√(m/k), ω = √(k/m), x = A·cos(ωt). The period does not depend on amplitude.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Watch it oscillate.' }, { k: 'lab', label: 'Lab', desc: 'Period and frequency.' }],
  controls: [{ k: 'm', label: 'Mass m', min: 0.5, max: 5, step: 0.1, val: 2, unit: 'kg' }, { k: 'k', label: 'Spring constant k', min: 5, max: 50, step: 1, val: 10, unit: 'N/m' }, { k: 'A', label: 'Amplitude A', min: 2, max: 10, step: 1, val: 5, unit: 'cm' }],
  compute: function (s) { const T = 2 * Math.PI * Math.sqrt(s.m / s.k), w = Math.sqrt(s.k / s.m); return { readouts: [['Period', fmt(T), 's'], ['Frequency', fmt(1 / T, 2), 'Hz'], ['Angular freq ω', fmt(w, 2), 'rad/s'], ['Amplitude', fmt(s.A), 'cm']], win: Math.abs(T - 2) < 0.05, winMsg: 'T = 2.0 s! 2π√(m/k) = 2 seconds a swing.' }; },
  plot: function (c, s, W, H, t) { const w = Math.sqrt(s.k / s.m), x = s.A * Math.cos(w * t) * 8; c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H); c.fillStyle = '#8d6e63'; c.fillRect(80, 60, 560, 12); c.strokeStyle = '#26221a'; c.lineWidth = 3; c.beginPath(); let px = 120; c.moveTo(px, 120); for (let i = 0; i < 8; i++) { px += 22; c.lineTo(px, 120 + (i % 2 ? 18 : -18)); } c.lineTo(120 + 8 * 22 + 20, 120); c.stroke(); const bx = 120 + 8 * 22 + 20 + x; c.fillStyle = '#3949ab'; c.fillRect(bx, 95, 60, 50); c.fillStyle = '#26221a'; c.font = '14px sans-serif'; c.fillText('x = ' + fmt(s.A * Math.cos(w * t), 1) + ' cm — simple harmonic motion', 60, 200); c.strokeStyle = '#2e7d32'; c.lineWidth = 2; c.beginPath(); for (let gx = 60; gx <= 660; gx += 4) { const tt = (gx - 60) / 600 * 6, yy = 290 - s.A * Math.cos(w * tt) * 8; gx === 60 ? c.moveTo(gx, yy) : c.lineTo(gx, yy); } c.stroke(); c.fillStyle = '#26221a'; c.font = '12px sans-serif'; c.fillText('x–t trace (cosine)', 60, 230); } },
{ id: 'rotational', title: 'Rotational Motion', subject: 'physics', grade: 'Class 11 · JEE', guide: 'kabir',
  blurb: 'Torque turns things: τ = Iα, I = mr² for a point mass. Bigger radius, harder to spin.',
  challenge: 'Make angular acceleration exactly 2 rad/s².', tip: 'α = τ/I and I = mr². Try τ = 1 N·m, m = 2 kg, r = 0.5 m.',
  theory: 'τ = Iα, I = mr² (point mass at radius r), ω = ω₀ + αt. Moment of inertia grows with r².',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Spin the disc.' }, { k: 'lab', label: 'Lab', desc: 'Torque and inertia.' }],
  controls: [{ k: 'm', label: 'Mass m', min: 1, max: 5, step: 0.5, val: 2, unit: 'kg' }, { k: 'r', label: 'Radius r', min: 0.2, max: 1, step: 0.1, val: 0.5, unit: 'm' }, { k: 'tau', label: 'Torque τ', min: 0.5, max: 5, step: 0.5, val: 2, unit: 'N·m' }],
  compute: function (s) { const I = s.m * s.r * s.r, al = s.tau / I; return { readouts: [['Moment of inertia', fmt(I, 2), 'kg·m²'], ['Angular accel α', fmt(al, 2), 'rad/s²'], ['ω after 2 s', fmt(al * 2, 2), 'rad/s'], ['Torque', fmt(s.tau, 1), 'N·m']], win: Math.abs(al - 2) < 0.05, winMsg: 'α = 2 rad/s²! τ/I = 1 / 0.5 = 2.' }; },
  plot: function (c, s, W, H, t) { const I = s.m * s.r * s.r, al = s.tau / I, ang = 0.5 * al * t * t; c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H); c.fillStyle = '#3949ab'; c.beginPath(); c.arc(360, 210, 110, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.moveTo(360, 210); c.lineTo(360 + Math.cos(ang) * 110, 210 + Math.sin(ang) * 110); c.stroke(); c.fillStyle = '#ffd54f'; c.beginPath(); c.arc(360 + Math.cos(ang) * 110, 210 + Math.sin(ang) * 110, 10, 0, 7); c.fill(); c.fillStyle = '#26221a'; c.font = '14px sans-serif'; c.fillText('The disc spins faster and faster — α = ' + fmt(al, 2) + ' rad/s²', 60, 380); } },
{ id: 'ac', title: 'AC Circuits — Impedance', subject: 'physics', grade: 'Class 12 · JEE', guide: 'kabir',
  blurb: 'In AC, inductor and capacitor fight each other: Z = √(R² + (X_L − X_C)²). At resonance they cancel.',
  challenge: 'Make the impedance exactly 100 Ω.', tip: 'Try raising R — Z is always at least R. With R = 100 Ω, Z = 100 Ω only if X_L = X_C.',
  theory: 'X_L = 2πfL, X_C = 1/2πfC, Z = √(R² + (X_L − X_C)²), I = V/Z. Resonance: X_L = X_C, Z = R (minimum).',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Impedance triangle.' }, { k: 'lab', label: 'Lab', desc: 'Resonance.' }],
  controls: [{ k: 'R', label: 'Resistance R', min: 10, max: 100, step: 5, val: 50, unit: 'Ω' }, { k: 'f', label: 'Frequency f', min: 10, max: 100, step: 5, val: 50, unit: 'Hz' }, { k: 'L', label: 'Inductance L', min: 0.05, max: 0.5, step: 0.05, val: 0.1, unit: 'H' }, { k: 'C', label: 'Capacitance C', min: 10, max: 100, step: 5, val: 50, unit: 'μF' }],
  compute: function (s) { const XL = 2 * Math.PI * s.f * s.L, XC = 1 / (2 * Math.PI * s.f * s.C * 1e-6), Z = Math.sqrt(s.R * s.R + (XL - XC) * (XL - XC)), I = 230 / Z; return { readouts: [['X_L', fmt(XL, 1), 'Ω'], ['X_C', fmt(XC, 1), 'Ω'], ['Impedance Z', fmt(Z, 1), 'Ω'], ['Current (230 V)', fmt(I, 2), 'A']], win: Math.abs(Z - 100) < 1, winMsg: 'Z = 100 Ω! Impedance, exactly.' }; },
  plot: function (c, s, W, H, t) { const XL = 2 * Math.PI * s.f * s.L, XC = 1 / (2 * Math.PI * s.f * s.C * 1e-6), Z = Math.sqrt(s.R * s.R + (XL - XC) * (XL - XC)); c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H); const ox = 200, oy = 300, sc = 1.6; c.strokeStyle = '#2e7d32'; c.lineWidth = 4; c.beginPath(); c.moveTo(ox, oy); c.lineTo(ox + s.R * sc, oy); c.stroke(); c.strokeStyle = '#b45309'; c.beginPath(); c.moveTo(ox + s.R * sc, oy); c.lineTo(ox + s.R * sc, oy - (XL - XC) * sc); c.stroke(); c.strokeStyle = '#3949ab'; c.beginPath(); c.moveTo(ox, oy); c.lineTo(ox + s.R * sc, oy - (XL - XC) * sc); c.stroke(); c.fillStyle = '#26221a'; c.font = '13px sans-serif'; c.fillText('R →', ox + s.R * sc / 2 - 10, oy + 20); c.fillText('X_L − X_C', ox + s.R * sc + 8, oy - (XL - XC) * sc / 2); c.fillText('Z = ' + fmt(Z, 1) + ' Ω', ox + 20, oy - (XL - XC) * sc - 14); c.fillText('Impedance triangle — at resonance X_L = X_C and Z = R.', 60, 380); } },
{ id: 'mole', title: 'Mole Concept', subject: 'chemistry', grade: 'Class 11 · JEE', guide: 'priya',
  blurb: 'A mole is 6.022×10²³ particles. n = mass / molar mass — weigh it, count it.',
  challenge: 'Make exactly 2 moles.', tip: 'n = m/M. With M = 18 g/mol (water), take m = 36 g.',
  theory: 'n = m/M, N = n·N_A, N_A = 6.022×10²³ /mol. One mole of water (18 g) has 6.022×10²³ molecules.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Count the particles.' }, { k: 'lab', label: 'Lab', desc: 'Moles and mass.' }],
  controls: [{ k: 'm', label: 'Mass m', min: 1, max: 100, step: 1, val: 18, unit: 'g' }, { k: 'M', label: 'Molar mass M', min: 1, max: 100, step: 1, val: 18, unit: 'g/mol' }],
  compute: function (s) { const n = s.m / s.M; return { readouts: [['Moles n', fmt(n, 2), 'mol'], ['Particles', (n * 6.022).toFixed(2) + '×10²³', ''], ['Mass', fmt(s.m), 'g'], ['Molar mass', fmt(s.M), 'g/mol']], win: Math.abs(n - 2) < 0.01, winMsg: '2 moles exactly! m/M = 36/18 = 2.' }; },
  plot: function (c, s, W, H, t) { const n = s.m / s.M, dots = Math.min(120, Math.round(n * 30)); c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H); c.fillStyle = '#0f766e'; for (let i = 0; i < dots; i++) { const x = 80 + (i % 12) * 46, y = 70 + Math.floor(i / 12) * 34; c.beginPath(); c.arc(x, y, 8, 0, 7); c.fill(); } c.fillStyle = '#26221a'; c.font = '14px sans-serif'; c.fillText(fmt(n, 2) + ' mol = ' + (n * 6.022).toFixed(2) + ' × 10²³ particles', 60, 380); } },
{ id: 'bohr', title: 'Bohr Atom & Spectra', subject: 'chemistry', grade: 'Class 11 · JEE', guide: 'priya',
  blurb: 'Electrons live in shells: E_n = −13.6/n² eV. Drop a shell and a photon flies out.',
  challenge: 'Make a photon of exactly 10.2 eV.', tip: 'From n = 2 to n = 1: E = 13.6×(1 − 1/4) = 10.2 eV — the Lyman-alpha line.',
  theory: 'E_n = −13.6/n² eV, r_n = 0.529·n² Å. Photon energy when falling n → 1: ΔE = 13.6(1 − 1/n²) eV.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Shells and photons.' }, { k: 'lab', label: 'Lab', desc: 'Energy levels.' }],
  controls: [{ k: 'n', label: 'Shell n', min: 1, max: 5, step: 1, val: 3, unit: '' }],
  compute: function (s) { const E = -13.6 / (s.n * s.n), ph = 13.6 * (1 - 1 / (s.n * s.n)); return { readouts: [['Energy E_n', fmt(E, 2), 'eV'], ['Radius', fmt(0.529 * s.n * s.n, 2), 'Å'], ['Photon to n=1', fmt(ph, 2), 'eV'], ['Shell', fmt(s.n, 0), '']], win: Math.abs(ph - 10.2) < 0.05, winMsg: '10.2 eV! The Lyman-alpha photon, hydrogen’s brightest line.' }; },
  plot: function (c, s, W, H, t) { const cx = 360, cy = 210; c.fillStyle = '#0b1026'; c.fillRect(0, 0, W, H); c.fillStyle = '#c2410c'; c.beginPath(); c.arc(cx, cy, 14, 0, 7); c.fill(); for (let k = 1; k <= 5; k++) { c.strokeStyle = 'rgba(255,255,255,' + (k === s.n ? '0.9' : '0.25') + ')'; c.beginPath(); c.arc(cx, cy, k * 32, 0, 7); c.stroke(); } const ang = t * 1.2; c.fillStyle = '#ffd54f'; c.beginPath(); c.arc(cx + Math.cos(ang) * s.n * 32, cy + Math.sin(ang) * s.n * 32, 8, 0, 7); c.fill(); c.strokeStyle = '#ffd54f'; c.lineWidth = 2; c.beginPath(); c.moveTo(cx + Math.cos(ang) * s.n * 32, cy + Math.sin(ang) * s.n * 32); c.lineTo(cx + 200, cy - 120); c.stroke(); c.fillStyle = '#ffd54f'; c.font = '13px sans-serif'; c.fillText('photon ' + fmt(13.6 * (1 - 1 / (s.n * s.n)), 2) + ' eV', cx + 150, cy - 130); } },
{ id: 'periodic', title: 'Periodic Trends', subject: 'chemistry', grade: 'Class 10 · 11', guide: 'priya',
  blurb: 'Across Period 3, atoms shrink and hold their electrons tighter. Slide across Na to Ar and watch both trends.',
  challenge: 'Find the element with ionisation energy above 1500 kJ/mol.', tip: 'It is the last one — argon, the noble gas. Its outer shell is full.',
  theory: 'Across a period, nuclear charge rises and atomic radius falls; ionisation energy generally rises (with small dips at half-filled shells).',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Slide across Period 3.' }, { k: 'lab', label: 'Lab', desc: 'Radius vs ionisation energy.' }],
  controls: [{ k: 'z', label: 'Element in Period 3', min: 1, max: 8, step: 1, val: 1, unit: '' }],
  compute: function (s) { const el = ['Na', 'Mg', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar'][s.z - 1], rad = [186, 160, 143, 118, 110, 102, 99, 94][s.z - 1], ie = [496, 738, 578, 786, 1012, 1000, 1251, 1521][s.z - 1]; return { readouts: [['Element', el, ''], ['Atomic radius', fmt(rad), 'pm'], ['Ionisation energy', fmt(ie), 'kJ/mol'], ['Position', fmt(s.z) + ' of 8', '']], win: ie > 1500, winMsg: 'Argon! Ionisation energy 1521 kJ/mol — a full shell holds tight.' }; },
  plot: function (c, s, W, H, t) { const rad = [186, 160, 143, 118, 110, 102, 99, 94], ie = [496, 738, 578, 786, 1012, 1000, 1251, 1521]; bars(c, [['Radius', rad[s.z - 1], '#3949ab'], ['IE ÷ 8', ie[s.z - 1] / 8, '#c2410c']], 200); c.fillStyle = '#26221a'; c.font = '14px sans-serif'; c.fillText('Period 3: Na Mg Al Si P S Cl Ar — radius falls, ionisation energy rises.', 60, 380); } },
{ id: 'equilibrium', title: 'Chemical Equilibrium', subject: 'chemistry', grade: 'Class 11 · JEE', guide: 'priya',
  blurb: 'A ⇌ B never stops — forward and back run at the same speed. Kc decides where it settles.',
  challenge: 'Get 75% conversion to B.', tip: 'x = Kc/(1+Kc). For 75%, you need Kc = 3.',
  theory: 'For A ⇌ B, Kc = [B]/[A]. At equilibrium the fraction converted is x = Kc/(1+Kc). Le Chatelier: the system shifts to undo a change.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Watch it settle.' }, { k: 'lab', label: 'Lab', desc: 'Kc and conversion.' }],
  controls: [{ k: 'Kc', label: 'Equilibrium constant Kc', min: 0.1, max: 10, step: 0.1, val: 1, unit: '' }, { k: 'A0', label: 'Starting [A]', min: 0.5, max: 2, step: 0.1, val: 1, unit: 'M' }],
  compute: function (s) { const x = s.Kc / (1 + s.Kc), conv = x * 100; return { readouts: [['Conversion', fmt(conv, 1), '%'], ['[A] at eq.', fmt(s.A0 * (1 - x), 2), 'M'], ['[B] at eq.', fmt(s.A0 * x, 2), 'M'], ['Kc', fmt(s.Kc, 1), '']], win: Math.abs(conv - 75) < 1, winMsg: '75% converted! Kc = 3 puts three quarters on the B side.' }; },
  plot: function (c, s, W, H, t) { const x = s.Kc / (1 + s.Kc); c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H); c.fillStyle = '#eee'; c.fillRect(120, 180, 480, 40); c.fillStyle = '#3949ab'; c.fillRect(120, 180, 480 * (1 - x), 40); c.fillStyle = '#0f766e'; c.fillRect(120 + 480 * (1 - x), 180, 480 * x, 40); c.fillStyle = '#26221a'; c.font = '14px sans-serif'; c.fillText('A ' + fmt((1 - x) * 100, 0) + '%', 130, 170); c.fillText('B ' + fmt(x * 100, 0) + '%', 520, 170); c.fillText('Forward and back reactions run at equal speed — nothing changes, but nothing stops.', 60, 260); } },
{ id: 'kinetics', title: 'Chemical Kinetics — Arrhenius', subject: 'chemistry', grade: 'Class 12 · JEE', guide: 'priya',
  blurb: 'Heat speeds reactions exponentially: k = A·e^(−Ea/RT). A little more temperature, a lot more rate.',
  challenge: 'Get the rate constant above 100 s⁻¹.', tip: 'Raise T — or lower Ea. Try T = 600 K with Ea = 50 kJ/mol: k jumps past 400 s⁻¹.',
  theory: 'k = A·e^(−Ea/RT). ln k = ln A − Ea/RT — a plot of ln k against 1/T is a straight line with slope −Ea/R.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Heat it up.' }, { k: 'lab', label: 'Lab', desc: 'Arrhenius plot.' }],
  controls: [{ k: 'Ea', label: 'Activation energy Ea', min: 20, max: 100, step: 5, val: 50, unit: 'kJ/mol' }, { k: 'T', label: 'Temperature T', min: 300, max: 600, step: 10, val: 400, unit: 'K' }],
  compute: function (s) { const k = 1e7 * Math.exp(-s.Ea * 1000 / (8.314 * s.T)); return { readouts: [['Rate constant k', k >= 100 ? fmt(k, 0) : fmt(k, 2), 's⁻¹'], ['Ea/RT', fmt(s.Ea * 1000 / (8.314 * s.T), 1), ''], ['Temperature', fmt(s.T), 'K'], ['A (pre-factor)', '1×10⁷', 's⁻¹']], win: k > 100, winMsg: 'k > 100 s⁻¹! Heat beats the activation barrier.' }; },
  plot: function (c, s, W, H, t) { plotGraph(c, function (invT) { return Math.log(1e7) - s.Ea * 1000 / 8.314 * invT; }, 0.0016, 0.0034, -5, 16, '#c2410c'); c.fillStyle = '#26221a'; c.font = '13px sans-serif'; c.fillText('ln k vs 1/T — a straight line, slope = −Ea/R', 60, 30); const x = 60 + (1 / s.T - 0.0016) / (0.0034 - 0.0016) * 600, y = 340 - (Math.log(1e7 * Math.exp(-s.Ea * 1000 / (8.314 * s.T))) + 5) / 21 * 300; c.fillStyle = '#3949ab'; c.beginPath(); c.arc(Math.max(60, Math.min(660, x)), Math.max(40, Math.min(340, y)), 8, 0, 7); c.fill(); } },
{ id: 'electrochem', title: 'Electrochemistry — Galvanic Cell', subject: 'chemistry', grade: 'Class 12 · JEE', guide: 'priya',
  blurb: 'A cell makes voltage from chemistry: E = E° − (0.0592/n)·log Q. Change the concentrations and the voltage follows.',
  challenge: 'Make the cell voltage exactly 1.10 V.', tip: 'Zn–Cu has E° = 1.10 V. Set Q = 1 and the Nernst term vanishes.',
  theory: 'E = E° − (0.0592/n)·log₁₀Q at 25 °C. Zn–Cu: E° = 1.10 V, n = 2.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Build the cell.' }, { k: 'lab', label: 'Lab', desc: 'Nernst equation.' }],
  controls: [{ k: 'cell', label: 'Cell', type: 'select', options: [['Zn–Cu · E° = 1.10 V', '0'], ['Mg–Cu · E° = 2.71 V', '1'], ['Fe–Cu · E° = 0.78 V', '2']], val: '0' }, { k: 'Q', label: 'Reaction quotient Q', min: 0.01, max: 10, step: 0.1, val: 2, unit: '' }],
  compute: function (s) { const E0 = [1.10, 2.71, 0.78][parseInt(s.cell, 10) || 0]; const E = E0 - 0.0592 / 2 * Math.log10(s.Q); return { readouts: [['Cell voltage', fmt(E, 3), 'V'], ['E°', fmt(E0, 2), 'V'], ['Q', fmt(s.Q, 2), ''], ['n', '2', 'e⁻']], win: Math.abs(E - 1.10) < 0.005 && parseInt(s.cell, 10) === 0, winMsg: 'E = 1.10 V! The classic Daniell cell.' }; },
  plot: function (c, s, W, H, t) { const E0 = [1.10, 2.71, 0.78][parseInt(s.cell, 10) || 0]; const E = E0 - 0.0592 / 2 * Math.log10(s.Q); c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H); c.strokeStyle = '#26221a'; c.lineWidth = 2; c.strokeRect(140, 140, 120, 140); c.strokeRect(460, 140, 120, 140); c.fillStyle = '#bfe3ff'; c.fillRect(142, 200, 116, 78); c.fillRect(462, 200, 116, 78); c.fillStyle = '#c2410c'; c.fillRect(190, 100, 20, 40); c.fillStyle = '#3949ab'; c.fillRect(510, 100, 20, 40); c.strokeStyle = '#0f766e'; c.beginPath(); c.moveTo(210, 100); c.lineTo(360, 60); c.lineTo(510, 100); c.stroke(); c.fillStyle = '#26221a'; c.font = 'bold 22px Georgia'; c.fillText(fmt(E, 2) + ' V', 330, 130); c.font = '13px sans-serif'; c.fillText('Electrons flow from the anode (left) to the cathode (right).', 60, 320); } },
{ id: 'organic', title: 'Organic — Alkanes', subject: 'chemistry', grade: 'Class 10 · 11 · JEE', guide: 'priya',
  blurb: 'Alkanes follow a pattern: CₙH₂ₙ₊₂. Add a carbon, add two hydrogens and 14 g/mol.',
  challenge: 'Build butane, C₄H₁₀.', tip: 'Set n = 4. Butane is the gas in lighters.',
  theory: 'Alkanes: CₙH₂ₙ₊₂, molar mass = 14n + 2 g/mol. Methane CH₄, ethane C₂H₆, propane C₃H₈, butane C₄H₁₀.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Grow the chain.' }, { k: 'lab', label: 'Lab', desc: 'Formula and mass.' }],
  controls: [{ k: 'n', label: 'Carbons n', min: 1, max: 8, step: 1, val: 3, unit: '' }],
  compute: function (s) { const H = 2 * s.n + 2, M = 14 * s.n + 2; const names = ['', 'Methane', 'Ethane', 'Propane', 'Butane', 'Pentane', 'Hexane', 'Heptane', 'Octane']; return { readouts: [['Name', names[s.n], ''], ['Formula', 'C' + s.n + 'H' + H, ''], ['Molar mass', fmt(M), 'g/mol'], ['Hydrogens', fmt(H), '']], win: s.n === 4, winMsg: 'Butane — C₄H₁₀! The gas in lighters.' }; },
  plot: function (c, s, W, H, t) { c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H); for (let i = 0; i < s.n; i++) { const x = 120 + i * 62, y = 210; c.strokeStyle = '#26221a'; c.lineWidth = 3; if (i < s.n - 1) { c.beginPath(); c.moveTo(x + 20, y); c.lineTo(x + 62 - 20, y); c.stroke(); } c.fillStyle = '#26221a'; c.beginPath(); c.arc(x, y, 22, 0, 7); c.fill(); c.fillStyle = '#fff'; c.font = 'bold 16px sans-serif'; c.fillText('C', x - 6, y + 6); c.fillStyle = '#0f766e'; c.font = '12px sans-serif'; c.fillText('H', x - 26, y - 28); c.fillText('H', x + 16, y - 28); } c.fillStyle = '#26221a'; c.font = '14px sans-serif'; c.fillText('C' + s.n + 'H' + (2 * s.n + 2) + ' — each new carbon adds CH₂ (14 g/mol).', 60, 300); } },
{ id: 'triggraph', title: 'Trigonometry — Sine & Cosine Graphs', subject: 'maths', grade: 'Class 11 · JEE', guide: 'meera',
  blurb: 'y = A·sin(fx + φ). Amplitude stretches it, frequency squeezes it, phase slides it.',
  challenge: 'Make the amplitude exactly 2.', tip: 'Set A = 2. The wave peaks at +2 and troughs at −2.',
  theory: 'y = A·sin(Bx + φ): amplitude A, period 2π/B, phase shift −φ/B.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Bend the wave.' }, { k: 'lab', label: 'Lab', desc: 'Amplitude, period, phase.' }],
  controls: [{ k: 'A', label: 'Amplitude A', min: 0.5, max: 3, step: 0.5, val: 1, unit: '' }, { k: 'f', label: 'Frequency f', min: 0.5, max: 3, step: 0.5, val: 1, unit: '' }, { k: 'ph', label: 'Phase φ', min: 0, max: 360, step: 15, val: 0, unit: '°' }],
  compute: function (s) { return { readouts: [['Amplitude', fmt(s.A, 1), ''], ['Period', fmt(360 / s.f, 0), '°'], ['Max value', fmt(s.A, 1), ''], ['Phase', fmt(s.ph, 0), '°']], win: Math.abs(s.A - 2) < 0.01, winMsg: 'Amplitude 2! The wave now peaks at y = 2.' }; },
  plot: function (c, s, W, H, t) { plotGraph(c, function (x) { return s.A * Math.sin(x * Math.PI / 180 * s.f + s.ph * Math.PI / 180); }, 0, 720, -3, 3, '#b45309'); c.fillStyle = '#26221a'; c.font = '13px sans-serif'; c.fillText('y = ' + fmt(s.A, 1) + '·sin(' + fmt(s.f, 1) + 'x + ' + fmt(s.ph, 0) + '°)', 60, 30); } },
{ id: 'complex', title: 'Complex Numbers', subject: 'maths', grade: 'Class 11 · JEE', guide: 'meera',
  blurb: 'a + bi lives on the Argand plane: modulus r = √(a²+b²), argument θ = tan⁻¹(b/a).',
  challenge: 'Make the modulus exactly 5.', tip: 'Try a = 3, b = 4 — the 3-4-5 triangle. r = √(9+16) = 5.',
  theory: 'z = a + bi, |z| = √(a²+b²), arg z = tan⁻¹(b/a). |z|² = z·z̄.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Argand plane.' }, { k: 'lab', label: 'Lab', desc: 'Modulus and argument.' }],
  controls: [{ k: 'a', label: 'Real part a', min: -5, max: 5, step: 0.5, val: 2, unit: '' }, { k: 'b', label: 'Imaginary part b', min: -5, max: 5, step: 0.5, val: 3, unit: '' }],
  compute: function (s) { const r = Math.hypot(s.a, s.b), th = Math.atan2(s.b, s.a) * 180 / Math.PI; return { readouts: [['Modulus |z|', fmt(r, 2), ''], ['Argument θ', fmt(th, 1), '°'], ['Conjugate', fmt(s.a, 1) + (s.b >= 0 ? ' − ' : ' + ') + fmt(Math.abs(s.b), 1) + 'i', ''], ['|z|²', fmt(r * r, 1), '']], win: Math.abs(r - 5) < 0.01, winMsg: '|z| = 5! A 3-4-5 triangle on the Argand plane.' }; },
  plot: function (c, s, W, H, t) { const cx = 360, cy = 210, sc = 26, px = cx + s.a * sc, py = cy - s.b * sc; c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H); c.strokeStyle = '#ddd'; c.beginPath(); c.moveTo(60, cy); c.lineTo(660, cy); c.moveTo(cx, 40); c.lineTo(cx, 380); c.stroke(); c.strokeStyle = '#b45309'; c.lineWidth = 3; c.beginPath(); c.moveTo(cx, cy); c.lineTo(px, py); c.stroke(); c.fillStyle = '#c2410c'; c.beginPath(); c.arc(px, py, 9, 0, 7); c.fill(); c.strokeStyle = '#3949ab'; c.setLineDash([5, 4]); c.beginPath(); c.moveTo(px, py); c.lineTo(px, cy); c.moveTo(px, py); c.lineTo(cx, py); c.stroke(); c.setLineDash([]); c.fillStyle = '#26221a'; c.font = '14px sans-serif'; c.fillText('z = ' + fmt(s.a, 1) + ' + ' + fmt(s.b, 1) + 'i', px + 12, py - 10); } },
{ id: 'matrices', title: 'Matrices & Determinants', subject: 'maths', grade: 'Class 12 · JEE', guide: 'meera',
  blurb: 'A 2×2 matrix transforms the unit square. Its determinant is the area scale factor — det = 0 squashes it flat.',
  challenge: 'Make the determinant exactly 1.', tip: 'det = ad − bc. Try a = 2, b = 1, c = 1, d = 1: det = 2 − 1 = 1.',
  theory: 'For [[a,b],[c,d]], det = ad − bc. det = 0 means no inverse; det = 1 means area is preserved.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Transform the square.' }, { k: 'lab', label: 'Lab', desc: 'Determinant and inverse.' }],
  controls: [{ k: 'a', label: 'a', min: -3, max: 3, step: 0.5, val: 2, unit: '' }, { k: 'b', label: 'b', min: -3, max: 3, step: 0.5, val: 1, unit: '' }, { k: 'c', label: 'c', min: -3, max: 3, step: 0.5, val: 1, unit: '' }, { k: 'd', label: 'd', min: -3, max: 3, step: 0.5, val: 2, unit: '' }],
  compute: function (s) { const det = s.a * s.d - s.b * s.c; return { readouts: [['Determinant', fmt(det, 1), ''], ['Inverse exists', det !== 0 ? 'yes' : 'no — det = 0', ''], ['Trace', fmt(s.a + s.d, 1), ''], ['Matrix', '[' + fmt(s.a, 1) + ' ' + fmt(s.b, 1) + '; ' + fmt(s.c, 1) + ' ' + fmt(s.d, 1) + ']', '']], win: Math.abs(det - 1) < 0.01, winMsg: 'det = 1! Area is preserved — the matrix is a pure rotation/shear.' }; },
  plot: function (c, s, W, H, t) { const ox = 360, oy = 210, sc = 60; function P(x, y) { return [ox + (s.a * x + s.b * y) * sc, oy - (s.c * x + s.d * y) * sc]; } c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H); const p00 = P(0, 0), p10 = P(1, 0), p11 = P(1, 1), p01 = P(0, 1); c.fillStyle = 'rgba(57,73,171,.25)'; c.strokeStyle = '#3949ab'; c.lineWidth = 2; c.beginPath(); c.moveTo(p00[0], p00[1]); c.lineTo(p10[0], p10[1]); c.lineTo(p11[0], p11[1]); c.lineTo(p01[0], p01[1]); c.closePath(); c.fill(); c.stroke(); c.strokeStyle = '#ddd'; c.beginPath(); c.moveTo(ox, oy); c.lineTo(ox + sc, oy); c.lineTo(ox + sc, oy - sc); c.lineTo(ox, oy - sc); c.closePath(); c.stroke(); c.fillStyle = '#26221a'; c.font = '13px sans-serif'; c.fillText('Grey: unit square. Blue: after the matrix. det = ' + fmt(s.a * s.d - s.b * s.c, 1), 60, 380); } },
{ id: 'probability', title: 'Probability — Coin Toss Lab', subject: 'maths', grade: 'Class 10 · 12 · JEE', guide: 'meera',
  blurb: 'Toss a coin 100 times. The more you toss, the closer the frequency gets to the true probability — the law of large numbers.',
  challenge: 'Get the heads frequency within 0.05 of the true probability.', tip: 'Run 100 tosses with a fair coin (p = 0.5). If it misses, run again — luck averages out.',
  theory: 'P(heads) = p. After n tosses, frequency ≈ p, and the gap shrinks like 1/√n — the law of large numbers.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Toss the coin.' }, { k: 'lab', label: 'Lab', desc: 'Frequency vs theory.' }],
  controls: [{ k: 'p', label: 'Coin bias p(heads)', min: 0.1, max: 0.9, step: 0.05, val: 0.5, unit: '' }, { k: 'run', label: 'Run 100 tosses', type: 'button', action: function (st) { let h = 0; for (let i = 0; i < 100; i++) if (Math.random() < st.p) h++; st.heads = h; st.n = 100; if (typeof Sound !== 'undefined') Sound.ding(); } }],
  compute: function (s) { if (s.n == null) return { readouts: [['Tosses', '0', ''], ['Heads', '—', ''], ['Frequency', 'press Run', ''], ['True p', fmt(s.p, 2), '']], win: false, winMsg: '' }; const f = s.heads / s.n; return { readouts: [['Tosses', fmt(s.n, 0), ''], ['Heads', fmt(s.heads, 0), ''], ['Frequency', fmt(f, 2), ''], ['True p', fmt(s.p, 2), '']], win: Math.abs(f - s.p) < 0.05, winMsg: 'Frequency ' + fmt(f, 2) + ' is within 0.05 of p = ' + fmt(s.p, 2) + '! Large numbers work.' }; },
  plot: function (c, s, W, H, t) { const f = s.n == null ? 0 : s.heads / s.n; bars(c, [['Heads', s.n == null ? 0 : s.heads, '#2e7d32'], ['Tails', s.n == null ? 0 : s.n - s.heads, '#b45309']], 100); c.fillStyle = '#26221a'; c.font = '14px sans-serif'; c.fillText(s.n == null ? 'Press “Run 100 tosses” — the bars will fill.' : 'Frequency ' + fmt(f, 2) + ' vs true p = ' + fmt(s.p, 2), 60, 380); } },
{ id: 'sequences', title: 'Sequences & Series — AP / GP', subject: 'maths', grade: 'Class 10 · 11 · JEE', guide: 'meera',
  blurb: 'Arithmetic adds the same each time; geometric multiplies. aₙ = a + (n−1)d or a·rⁿ⁻¹.',
  challenge: 'Make the 5th term exactly 32.', tip: 'Switch to GP with a = 2, r = 2: 2, 4, 8, 16, 32.',
  theory: 'AP: aₙ = a + (n−1)d, Sₙ = n/2·(2a + (n−1)d). GP: aₙ = a·rⁿ⁻¹, Sₙ = a(rⁿ−1)/(r−1).',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Grow the sequence.' }, { k: 'lab', label: 'Lab', desc: 'nth term and sum.' }],
  controls: [{ k: 'type', label: 'Sequence type', type: 'select', options: [['Arithmetic (AP)', '0'], ['Geometric (GP)', '1']], val: '0' }, { k: 'a', label: 'First term a', min: 1, max: 5, step: 1, val: 2, unit: '' }, { k: 'd', label: 'Difference / ratio', min: 1, max: 3, step: 1, val: 2, unit: '' }, { k: 'n', label: 'Terms n', min: 1, max: 10, step: 1, val: 5, unit: '' }],
  compute: function (s) { const gp = parseInt(s.type, 10) === 1; const an = gp ? s.a * Math.pow(s.d, s.n - 1) : s.a + (s.n - 1) * s.d; let sum = 0; for (let i = 0; i < s.n; i++) sum += gp ? s.a * Math.pow(s.d, i) : s.a + i * s.d; return { readouts: [[(gp ? 'GP' : 'AP') + ' term ' + s.n, fmt(an), ''], ['Sum of ' + s.n + ' terms', fmt(sum), ''], ['First term', fmt(s.a), ''], ['d / r', fmt(s.d), '']], win: an === 32 && s.n === 5, winMsg: '5th term = 32! GP: 2, 4, 8, 16, 32.' }; },
  plot: function (c, s, W, H, t) { const gp = parseInt(s.type, 10) === 1; const terms = []; let mx = 1; for (let i = 0; i < s.n; i++) { const v = gp ? s.a * Math.pow(s.d, i) : s.a + i * s.d; terms.push(['a' + (i + 1), v, '#3949ab']); mx = Math.max(mx, v); } bars(c, terms, mx); } },
{ id: 'calculus', title: 'Calculus — Derivatives', subject: 'maths', grade: 'Class 11 · 12 · JEE', guide: 'meera',
  blurb: 'The derivative is the slope of the tangent. For f = xⁿ, f′ = n·xⁿ⁻¹ — watch the tangent line tilt as you move x.',
  challenge: 'Make the slope exactly 4 at x = 1.', tip: 'f′ = n·xⁿ⁻¹. Try n = 4 at x = 1: f′ = 4·1³ = 4.',
  theory: 'If f(x) = xⁿ, then f′(x) = n·xⁿ⁻¹. The derivative at a point is the slope of the tangent there.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Slide along the curve.' }, { k: 'lab', label: 'Lab', desc: 'Tangent slope.' }],
  controls: [{ k: 'n', label: 'Power n', min: 1, max: 4, step: 1, val: 2, unit: '' }, { k: 'x', label: 'Point x', min: 0, max: 3, step: 0.1, val: 1, unit: '' }],
  compute: function (s) { const f = Math.pow(s.x, s.n), fp = s.n * Math.pow(s.x, s.n - 1); return { readouts: [['f(x)', fmt(f, 2), ''], ["f′(x) = slope", fmt(fp, 2), ''], ['Power n', fmt(s.n, 0), ''], ['Point x', fmt(s.x, 1), '']], win: Math.abs(fp - 4) < 0.05 && Math.abs(s.x - 1) < 0.05, winMsg: 'Slope = 4 at x = 1! f′ = 4·1³ = 4 — you found n = 4.' }; },
  plot: function (c, s, W, H, t) { const fp = s.n * Math.pow(s.x, s.n - 1); plotGraph(c, function (x) { return Math.pow(x, s.n); }, 0, 3, 0, Math.max(10, Math.pow(3, s.n)), '#b45309'); const X0 = 60, Y1 = 340, sc = 600 / 3, ysc = 300 / Math.max(10, Math.pow(3, s.n)); const px = X0 + s.x * sc, py = Y1 - Math.pow(s.x, s.n) * ysc; c.strokeStyle = '#2e7d32'; c.lineWidth = 3; c.beginPath(); c.moveTo(px - 70, py + fp * 70 * (ysc / sc)); c.lineTo(px + 70, py - fp * 70 * (ysc / sc)); c.stroke(); c.fillStyle = '#c2410c'; c.beginPath(); c.arc(px, py, 8, 0, 7); c.fill(); c.fillStyle = '#26221a'; c.font = '13px sans-serif'; c.fillText('Tangent slope = ' + fmt(fp, 2), 60, 30); } },
{ id: 'integrals', title: 'Calculus — Integrals & Area', subject: 'maths', grade: 'Class 12 · JEE', guide: 'meera',
  blurb: 'An integral is area under a curve. Riemann rectangles approximate it — more rectangles, closer to the truth.',
  challenge: 'Get the Riemann sum within 0.1 of the exact area.', tip: 'Use 50 rectangles. The error shrinks as the rectangles get thinner.',
  theory: '∫ₐᵇ xⁿ dx = (bⁿ⁺¹ − aⁿ⁺¹)/(n+1). A Riemann sum with N rectangles approaches it as N grows.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Fill the area.' }, { k: 'lab', label: 'Lab', desc: 'Exact vs Riemann.' }],
  controls: [{ k: 'n', label: 'Power n', min: 1, max: 3, step: 1, val: 2, unit: '' }, { k: 'b', label: 'Upper limit b', min: 1, max: 4, step: 0.5, val: 2, unit: '' }, { k: 'N', label: 'Rectangles N', min: 2, max: 50, step: 1, val: 4, unit: '' }],
  compute: function (s) { const exact = (Math.pow(s.b, s.n + 1)) / (s.n + 1); let sum = 0; const h = s.b / s.N; for (let i = 1; i <= s.N; i++) sum += Math.pow(i * h, s.n) * h; return { readouts: [['Exact area', fmt(exact, 2), ''], ['Riemann sum', fmt(sum, 2), ''], ['Error', fmt(Math.abs(sum - exact), 2), ''], ['Rectangles', fmt(s.N, 0), '']], win: Math.abs(sum - exact) < 0.1, winMsg: 'Within 0.1 of the exact area! More rectangles, better estimate.' }; },
  plot: function (c, s, W, H, t) { const X0 = 60, Y1 = 340, sc = 600 / 4, ysc = 300 / Math.max(10, Math.pow(4, s.n)); c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H); const h = s.b / s.N; c.fillStyle = 'rgba(57,73,171,.3)'; for (let i = 0; i < s.N; i++) { const x = X0 + i * h * sc, y = Y1 - Math.pow((i + 1) * h, s.n) * ysc; c.fillRect(x, y, h * sc - 1, Y1 - y); } plotGraph(c, function (x) { return Math.pow(x, s.n); }, 0, 4, 0, Math.max(10, Math.pow(4, s.n)), '#b45309'); c.fillStyle = '#26221a'; c.font = '13px sans-serif'; c.fillText('Rectangles under y = x^' + s.n + ' from 0 to ' + s.b, 60, 30); } },
{ id: 'vectors', title: 'Vectors — Addition & Dot Product', subject: 'maths', grade: 'Class 11 · JEE', guide: 'meera',
  blurb: 'Add vectors tip-to-tail. The dot product a·b = |a||b|cosθ is zero exactly when they are perpendicular.',
  challenge: 'Make the dot product exactly 0.', tip: 'Pick b perpendicular to a. If a = (3, 4), try b = (4, −3): 3·4 + 4·(−3) = 0.',
  theory: 'a + b is tip-to-tail. a·b = aₓbₓ + a_yb_y = |a||b|cosθ. a·b = 0 means perpendicular.',
  modes: [{ k: 'intro', label: 'Intro', desc: 'Add the arrows.' }, { k: 'lab', label: 'Lab', desc: 'Dot product.' }],
  controls: [{ k: 'ax', label: 'aₓ', min: -5, max: 5, step: 0.5, val: 3, unit: '' }, { k: 'ay', label: 'a_y', min: -5, max: 5, step: 0.5, val: 4, unit: '' }, { k: 'bx', label: 'bₓ', min: -5, max: 5, step: 0.5, val: 2, unit: '' }, { k: 'by', label: 'b_y', min: -5, max: 5, step: 0.5, val: 1, unit: '' }],
  compute: function (s) { const dot = s.ax * s.bx + s.ay * s.by, ma = Math.hypot(s.ax, s.ay), mb = Math.hypot(s.bx, s.by); const ang = ma * mb === 0 ? 0 : Math.acos(Math.max(-1, Math.min(1, dot / (ma * mb)))) * 180 / Math.PI; return { readouts: [['a + b', '(' + fmt(s.ax + s.bx, 1) + ', ' + fmt(s.ay + s.by, 1) + ')', ''], ['Dot product', fmt(dot, 1), ''], ['Angle between', fmt(ang, 1), '°'], ['|a|, |b|', fmt(ma, 2) + ', ' + fmt(mb, 2), '']], win: Math.abs(dot) < 0.01, winMsg: 'Dot product 0 — the vectors are perpendicular!' }; },
  plot: function (c, s, W, H, t) { const ox = 360, oy = 210, sc = 26; function arrow(x1, y1, x2, y2, col) { c.strokeStyle = col; c.lineWidth = 3; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); const a = Math.atan2(y2 - y1, x2 - x1); c.beginPath(); c.moveTo(x2, y2); c.lineTo(x2 - 12 * Math.cos(a - 0.4), y2 - 12 * Math.sin(a - 0.4)); c.lineTo(x2 - 12 * Math.cos(a + 0.4), y2 - 12 * Math.sin(a + 0.4)); c.closePath(); c.fillStyle = col; c.fill(); } c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H); arrow(ox, oy, ox + s.ax * sc, oy - s.ay * sc, '#3949ab'); arrow(ox + s.ax * sc, oy - s.ay * sc, ox + (s.ax + s.bx) * sc, oy - (s.ay + s.by) * sc, '#0f766e'); arrow(ox, oy, ox + (s.ax + s.bx) * sc, oy - (s.ay + s.by) * sc, '#c2410c'); c.fillStyle = '#26221a'; c.font = '13px sans-serif'; c.fillText('Blue = a, teal = b (tip-to-tail), orange = a + b', 60, 40); } }
];
function buildGeneric(sim) {
  const st = { won: false, t: 0, heads: null, n: null };
  sim.controls.forEach(function (ct) { st[ct.k] = ct.val; });
  function draw() {
    const c = ctxOf(); c.fillStyle = '#fffdf4'; c.fillRect(0, 0, 720, 420);
    try { sim.plot(c, st, 720, 420, st.t); } catch (e) { c.fillStyle = '#26221a'; c.font = '14px sans-serif'; c.fillText('This sim is loading its drawing…', 60, 210); }
    let r;
    try { r = sim.compute(st); } catch (e) { r = { readouts: [['—', '—', '']], win: false, winMsg: '' }; }
    setReadouts(r.readouts);
    if (r.win && !st.won) { st.won = true; win(sim, r.winMsg || 'Challenge complete!'); }
  }
  function loop() { st.t += 1 / 60; draw(); if (current === sim) raf = requestAnimationFrame(loop); }
  const ctl = document.getElementById('controls');
  sim.controls.forEach(function (ct) {
    if (ct.type === 'select') ctl.appendChild(selectRow(ct.label, ct.options, ct.val, function (v) { st[ct.k] = v; st.won = false; }));
    else if (ct.type === 'button') { const b = el('button', 'ghost-btn', ct.label); b.style.margin = '4px 4px 4px 0'; b.addEventListener('click', function () { ct.action(st); st.won = false; }); ctl.appendChild(b); }
    else ctl.appendChild(sliderRow(ct.label, ct.min, ct.max, ct.step, ct.val, ct.unit || '', function (v) { st[ct.k] = v; st.won = false; }));
  });
  document.getElementById('btn-play').textContent = '▶ Play';
  document.getElementById('btn-play').onclick = function () { if (typeof Sound !== 'undefined') Sound.ding(); setTip(sim.tip); };
  document.getElementById('btn-reset').onclick = function () { sim.controls.forEach(function (ct) { if (ct.type !== 'button') st[ct.k] = ct.val; }); st.won = false; st.heads = null; st.n = null; document.getElementById('winbox').classList.remove('show'); };
  document.getElementById('btn-challenge').onclick = function () { setTip('Challenge: ' + sim.challenge); };
  setTheory('<details open><summary>Theory — in one breath</summary><p>' + sim.theory + '</p></details>');
  modeTiles(sim, function (mode) { setTip(sim.tip); loop(); });
  draw();
}

/* ---------- builders + init ---------- */
const SIM_BUILDERS = { projectile: buildProjectile, pendulum: buildPendulum, ohms: buildOhms, lens: buildLens, titration: buildTitration, quadratic: buildQuadratic, unitcircle: buildUnitCircle };
GENERIC_SIMS.forEach(function (s) { SIM_BUILDERS[s.id] = buildGeneric; SIMS.push(s); });
if (typeof globalThis !== 'undefined') globalThis.ArjunaGeneric = GENERIC_SIMS;
if (typeof document !== 'undefined' && document.getElementById) {
  Game.state = Game.load(); Game.render();
  let filter = 'all';
  renderLibrary(filter, '');
  document.getElementById('search').addEventListener('input', e => renderLibrary(filter, e.target.value.trim().toLowerCase()));
  document.querySelectorAll('.chip').forEach(ch => ch.addEventListener('click', () => {
    document.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', 'false'));
    ch.setAttribute('aria-pressed', 'true'); filter = ch.dataset.filter; renderLibrary(filter, document.getElementById('search').value.trim().toLowerCase());
  }));
  addEventListener('hashchange', route);
  route();
}

/* ---------- v2: class paths (NCERT / CBSE, NEP 2020), formulas, revision cards,
   daily challenge, multilingual UI, teacher demo mode, personal bests ---------- */
const PATHS = [
  { cls: 'Class 9', ch: 'Motion · Force & Laws of Motion · Gravitation · Sound', sims: ['projectile', 'kinematics', 'force', 'gravitation', 'waves'], note: 'Start here: how things move.' },
  { cls: 'Class 10', ch: 'Electricity · Light: Reflection & Refraction · Acids, Bases & Salts · Carbon Compounds', sims: ['ohms', 'lens', 'mirror', 'titration', 'organic', 'probability'], note: 'Circuits, lenses and pH — the board-exam core.' },
  { cls: 'Class 11', ch: 'Kinematics · Laws of Motion · Work, Energy & Power · Oscillations · Equilibrium · Trigonometry · Complex Numbers', sims: ['projectile', 'pendulum', 'shmspring', 'workenergy', 'unitcircle', 'triggraph', 'complex', 'equilibrium', 'mole', 'bohr'], note: 'The JEE foundation year.' },
  { cls: 'Class 12', ch: 'Current Electricity · Ray Optics · Electrochemistry · Chemical Kinetics · Calculus · Matrices · Vectors', sims: ['ohms', 'lens', 'ac', 'rotational', 'electrochem', 'kinetics', 'calculus', 'integrals', 'matrices', 'vectors'], note: 'Board + entrance depth.' },
  { cls: 'JEE', ch: 'Mechanics · E&M · Optics · Physical Chemistry · Algebra & Calculus', sims: ['projectile', 'pendulum', 'ohms', 'lens', 'gravitation', 'electrostatics', 'magnetism', 'ac', 'bohr', 'kinetics', 'quadratic', 'calculus', 'matrices', 'vectors', 'probability'], note: 'All sims, timed challenges.' },
  { cls: 'MHT CET', ch: 'Maharashtra State Board Class 11–12 PCM syllabus', sims: ['projectile', 'ohms', 'lens', 'quadratic', 'unitcircle', 'kinematics', 'workenergy', 'mole', 'triggraph', 'sequences'], note: 'Speed + accuracy: short, sharp challenges.' }
];
const FORMULAS = [
  { t: 'Projectile', f: 'R = u²·sin2θ / g · H = u²·sin²θ / 2g · T = 2u·sinθ / g' },
  { t: 'Pendulum', f: 'T = 2π√(L/g)' },
  { t: 'Ohm’s Law', f: 'V = IR · P = VI = I²R' },
  { t: 'Lens', f: '1/f = 1/v − 1/u · m = −v/u' },
  { t: 'pH', f: 'pH = −log₁₀[H⁺] · pH + pOH = 14' },
  { t: 'Quadratic', f: 'x = (−b ± √(b²−4ac)) / 2a · vertex x = −b/2a' },
  { t: 'Unit circle', f: 'sin²θ + cos²θ = 1 · tan θ = sin θ / cos θ' },
  { t: 'Kinematics', f: 'v = u + at · s = ut + ½at² · v² = u² + 2as' },
  { t: 'Gravitation', f: 'g = GM/r² · v_orb = √(GM/r) · v_esc = √(2GM/r)' },
  { t: 'Waves', f: 'v = fλ' },
  { t: 'Coulomb', f: 'F = k·q₁q₂/r² · k = 9×10⁹ N·m²/C²' },
  { t: 'Magnetism', f: 'B = μ₀I/2πr' },
  { t: 'SHM', f: 'T = 2π√(m/k) · ω = √(k/m)' },
  { t: 'AC', f: 'X_L = 2πfL · X_C = 1/2πfC · Z = √(R² + (X_L − X_C)²)' },
  { t: 'Mole', f: 'n = m/M · N = n·N_A' },
  { t: 'Bohr', f: 'E_n = −13.6/n² eV' },
  { t: 'Arrhenius', f: 'k = A·e^(−Ea/RT)' },
  { t: 'Nernst', f: 'E = E° − (0.0592/n)·log Q' },
  { t: 'Calculus', f: 'd/dx xⁿ = n·xⁿ⁻¹ · ∫xⁿ dx = xⁿ⁺¹/(n+1)' }
];
const CARDS = [
  { q: 'At what angle is projectile range maximum?', a: '45° (without air resistance). R = u²·sin2θ / g is largest when sin2θ = 1.' },
  { q: 'What does the period of a pendulum depend on?', a: 'Only length and gravity: T = 2π√(L/g). Not mass, not (much) amplitude.' },
  { q: 'If voltage doubles and resistance stays the same, current…?', a: 'Doubles. V = IR, so I = V/R.' },
  { q: 'A lens forms an image with v < 0. Real or virtual?', a: 'Virtual — upright, on the same side as the object.' },
  { q: 'What is the pH of a neutral solution at 25 °C?', a: 'pH 7. [H⁺] = 10⁻⁷ mol/L.' },
  { q: 'When does a quadratic have no real roots?', a: 'When the discriminant b² − 4ac is negative.' },
  { q: 'sin 45° = cos 45° = ?', a: '√2/2 ≈ 0.707.' },
  { q: 'In a titration, what is the equivalence point?', a: 'Moles of acid = moles of base. For 25 mL 0.080 M HCl + 0.100 M NaOH, that is 20.0 mL, pH 7.' },
  { q: 'Energy at the top of a pendulum swing is…?', a: 'All potential energy. At the bottom it is all kinetic.' },
  { q: 'Power in a circuit can also be written as…?', a: 'P = I²R and P = V²/R.' },
  { q: 'A car goes from 5 m/s to 25 m/s in 10 s. Its acceleration is…?', a: 'a = (25 − 5)/10 = 2 m/s².' },
  { q: 'Why does the Moon stay in orbit instead of falling?', a: 'It IS falling — around the Earth. Its sideways speed keeps it missing the ground.' },
  { q: 'If you double the distance between two charges, the force…?', a: 'Becomes one quarter — Coulomb’s law is 1/r².' },
  { q: 'What is the escape speed from Earth?', a: '11.2 km/s — √2 times the 7.9 km/s orbital speed.' },
  { q: 'How many particles are in 2 moles of water?', a: '2 × 6.022×10²³ = 1.2×10²⁴ molecules.' },
  { q: 'When is the dot product of two vectors zero?', a: 'When they are perpendicular — cos 90° = 0.' }
];
const I18N = {
  en: { hero_title: 'Play with simulations.', hero_lede: 'Physics, Chemistry and Maths you can touch — fire a cannon, swing a pendulum, wire a circuit. Built for Class 9–12, JEE and MHT CET, in the NCERT spirit of learning by doing.', hero_cta: 'Explore Our Sims', daily_title: 'Today’s challenge' },
  mr: { hero_title: 'विज्ञान खेळून शिका.', hero_lede: 'भौतिकशास्त्र, रसायनशास्त्र आणि गणित — तोफ डागा, लंबक हलवा, परिपथ जोडा. इयत्ता ९–१२, JEE आणि MHT CET साठी, NCERT च्या “करून शिका” भावनेने.', hero_cta: 'शिकायला सुरुवात करा', daily_title: 'आजचे आव्हान' },
  hi: { hero_title: 'विज्ञान को खेलकर सीखें।', hero_lede: 'भौतिकी, रसायन और गणित — तोप चलाएँ, लोलक झुलाएँ, परिपथ बनाएँ। कक्षा ९–१२, JEE और MHT CET के लिए, NCERT की “करके सीखो” भावना से।', hero_cta: 'सीखना शुरू करें', daily_title: 'आज की चुनौती' }
};
const COVERAGE = {
  built: 'Projectile, Pendulum, Ohm’s Law, Lens, pH & Titration, Quadratic, Unit Circle, Kinematics, Laws of Motion, Work & Energy, Gravitation, Thermodynamics (ideal gas), Waves, Electrostatics, Magnetism, Mirrors, Spring SHM, Rotational Motion, AC Circuits, Mole Concept, Bohr Atom, Periodic Trends, Equilibrium, Kinetics, Electrochemistry, Alkanes, Trig Graphs, Complex Numbers, Matrices, Probability, Sequences, Derivatives, Integrals, Vectors.',
  planned: 'Thermodynamics 2nd law & Carnot cycle, Kinetic Theory of Gases, Damped & driven oscillations, EMI & AC generators, Semiconductors & logic gates, Atoms & Nuclei (radioactive decay), Coordination compounds, Haloalkanes & alcohols, Aldehydes / ketones / carboxylic acids, Amines, Biomolecules, Polymers, Permutations & Combinations, Binomial Theorem, Limits, Differential Equations, 3D Geometry, Coordinate Geometry, Statistics & probability distributions, Solutions, p-block & d-block elements, Surface Chemistry.'
};
function renderCoverage() {
  const el = document.getElementById('coverage-list'); if (!el) return;
  el.innerHTML = '<p><b>Built (' + SIMS.length + ' working sims):</b> ' + COVERAGE.built + '</p>' +
    '<p><b>Planned next — honest list, not built yet, so not linked as sims:</b> ' + COVERAGE.planned + '</p>';
}
function wireSound() {
  const btn = document.getElementById('btn-sound'), vol = document.getElementById('sound-vol');
  if (btn) {
    const upd = function () { btn.textContent = Sound.muted ? '🔇 Sound off' : '🔊 Sound on'; btn.setAttribute('aria-pressed', String(!Sound.muted)); };
    upd();
    btn.addEventListener('click', function () { Sound.muted = !Sound.muted; Sound.save(); upd(); if (!Sound.muted) Sound.ding(); });
  }
  if (vol) { vol.value = Math.round(Sound.volume * 100); vol.addEventListener('input', function () { Sound.volume = vol.value / 100; Sound.save(); }); }
  document.addEventListener('click', function (e) { if (e.target && e.target.closest && e.target.closest('button') && typeof Sound !== 'undefined') Sound.click(); });
  const ct = document.getElementById('crew-turn'); if (ct) ct.addEventListener('click', function () { crew3DMode = crew3DMode === 'turn' ? 'idle' : 'turn'; });
  const cc = document.getElementById('crew-cheer'); if (cc) cc.addEventListener('click', crewCheer);
  const cv3 = document.getElementById('crew3d'); if (cv3) cv3.addEventListener('click', crewCheer);
}
function renderPaths() {
  const g = document.getElementById('path-grid'); if (!g) return; g.innerHTML = '';
  PATHS.forEach(p => {
    const d = el('div', 'path-card');
    d.innerHTML = '<h3>' + p.cls + '</h3><p>' + p.ch + '</p><p>' + p.note + '</p>' +
      p.sims.map(id => { const s = SIMS.find(x => x.id === id); return s ? '<a href="#/' + id + '">' + s.title + ' →</a>' : ''; }).join('<br>');
    g.appendChild(d);
  });
}
function renderFormulas() {
  const l = document.getElementById('formula-list'); if (!l) return; l.innerHTML = '';
  FORMULAS.forEach(f => { const d = el('div', 'formula'); d.innerHTML = '<b>' + f.t + ':</b> ' + f.f; l.appendChild(d); });
}
let cardIdx = 0, cardFlipped = false;
function showCard() {
  const c = CARDS[cardIdx];
  const q = document.getElementById('flash-q'), a = document.getElementById('flash-a');
  if (!q) return;
  q.textContent = c.q; a.textContent = cardFlipped ? c.a : 'Tap to reveal the answer…';
}
function renderDaily() {
  const elT = document.getElementById('daily-text'); if (!elT) return;
  const day = Math.floor(Date.now() / 86400000);
  const sim = SIMS[day % SIMS.length];
  elT.innerHTML = '<b>' + sim.title + ':</b> ' + sim.challenge + ' <a href="#/' + sim.id + '">Play it →</a>';
}
function renderLeader() {
  const l = document.getElementById('leader-list'); if (!l || !Game.state) return;
  const s = Game.state;
  l.innerHTML = '<li>⭐ <b>' + s.score + ' points</b> · Level ' + Game.level() + ' · 🔥 ' + s.streak + ' streak</li>' +
    '<li>🏅 Badges: ' + (s.badges.length ? s.badges.length + ' / ' + SIMS.length + ' sims — ' + s.badges.join(', ') : 'none yet') + '</li>' +
    '<li>Sims completed: ' + s.badges.length + ' of ' + SIMS.length + '</li>';
}
function setLang(lang) {
  const dict = I18N[lang] || I18N.en;
  document.querySelectorAll('[data-i18n]').forEach(e => { const k = e.getAttribute('data-i18n'); if (dict[k]) e.textContent = dict[k]; });
  document.querySelectorAll('.lang-btn').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  try { localStorage.setItem('arjun-lang', lang); } catch (e) {}
}
function renderBrowseLists() {
  const sl = document.getElementById('subj-list'); if (!sl) return; sl.innerHTML = '';
  Object.keys(SUBJ).forEach(k => {
    const n = SIMS.filter(x => x.subject === k).length;
    const li = el('li', '');
    li.innerHTML = '<a href="#/browse" data-subj="' + k + '">' + SUBJ[k].label + '</a> <span class="count">(' + n + ' sim' + (n === 1 ? '' : 's') + ')</span>';
    li.querySelector('a').addEventListener('click', () => { document.querySelectorAll('#view-browse .chip').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.filter === k))); renderLibrary(k, ''); });
    sl.appendChild(li);
  });
  const bp = document.getElementById('browse-paths'); if (!bp) return; bp.innerHTML = '';
  PATHS.forEach(p => {
    const li = el('li', '');
    li.innerHTML = '<a href="#/' + p.sims[0] + '">' + p.cls + '</a> <span class="count">' + p.sims.length + ' sims</span>';
    bp.appendChild(li);
  });
}
if (typeof document !== 'undefined' && document.getElementById) {
  renderPaths(); renderFormulas(); renderDaily(); renderLeader(); showCard(); renderBrowseLists(); renderCrew(); renderCoverage(); wireSound(); drawCrew3D();
  const heroSlot = document.getElementById('char-slot-hero');
  if (heroSlot) heroSlot.innerHTML = characterSVG('arjun', 'idle');
  const sb = document.getElementById('search-browse');
  if (sb) sb.addEventListener('input', e => renderLibrary(document.querySelector('#view-browse .chip[aria-pressed="true"]')?.dataset.filter || 'all', e.target.value.trim().toLowerCase()));
  document.querySelectorAll('#view-browse .chip').forEach(ch => ch.addEventListener('click', () => {
    document.querySelectorAll('#view-browse .chip').forEach(c => c.setAttribute('aria-pressed', 'false'));
    ch.setAttribute('aria-pressed', 'true'); renderLibrary(ch.dataset.filter, sb ? sb.value.trim().toLowerCase() : '');
  }));
  const stepBtn = document.getElementById('btn-step');
  if (stepBtn) stepBtn.addEventListener('click', () => { if (typeof stepFn === 'function') stepFn(); else setTip('This sim updates live as you drag — use a slider or the Play button to move it.'); });
  const eraseBtn = document.getElementById('btn-erase');
  if (eraseBtn) eraseBtn.addEventListener('click', () => { if (typeof eraseFn === 'function') eraseFn(); else setTip('Nothing to erase here yet — fire or play first, then Erase clears the old results.'); });
  const speedBtn = document.getElementById('btn-speed');
  if (speedBtn) speedBtn.addEventListener('click', () => { slowMode = !slowMode; speedBtn.setAttribute('aria-pressed', String(slowMode)); speedBtn.textContent = slowMode ? 'Slow motion (½×)' : 'Normal speed'; });
  const rulerBtn = document.getElementById('tool-ruler');
  if (rulerBtn) rulerBtn.addEventListener('click', () => { const on = rulerBtn.getAttribute('aria-pressed') !== 'true'; rulerBtn.setAttribute('aria-pressed', String(on)); document.getElementById('ruler-strip').hidden = !on; });
  const gridBtn = document.getElementById('tool-grid');
  if (gridBtn) gridBtn.addEventListener('click', () => { const on = gridBtn.getAttribute('aria-pressed') !== 'true'; gridBtn.setAttribute('aria-pressed', String(on)); document.querySelector('.stage').classList.toggle('grid-on', on); });
  const swBtn = document.getElementById('tool-stopwatch');
  if (swBtn) swBtn.addEventListener('click', () => {
    const on = swBtn.getAttribute('aria-pressed') !== 'true'; swBtn.setAttribute('aria-pressed', String(on));
    if (on) { swStart = Date.now(); swTimer = setInterval(() => { const c = document.getElementById('tool-clock'); if (c) c.textContent = ((Date.now() - swStart) / 1000).toFixed(1) + ' s'; }, 100); }
    else { clearInterval(swTimer); const c = document.getElementById('tool-clock'); if (c) c.textContent = '0.0 s'; }
  });
  document.getElementById('flash-card').addEventListener('click', () => { cardFlipped = !cardFlipped; showCard(); });
  document.getElementById('flash-next').addEventListener('click', () => { cardIdx = (cardIdx + 1) % CARDS.length; cardFlipped = false; showCard(); });
  document.getElementById('flash-prev').addEventListener('click', () => { cardIdx = (cardIdx - 1 + CARDS.length) % CARDS.length; cardFlipped = false; showCard(); });
  document.querySelectorAll('.lang-btn').forEach(b => b.addEventListener('click', () => setLang(b.dataset.lang)));
  try { const saved = localStorage.getItem('arjun-lang'); if (saved && I18N[saved]) setLang(saved); } catch (e) {}
  document.getElementById('btn-demo').addEventListener('click', function () {
    const on = document.body.classList.toggle('demo-on');
    this.textContent = on ? 'Turn off Teacher Demo Mode' : 'Turn on Teacher Demo Mode';
    document.getElementById('demo-note').textContent = on ? 'Demo mode on: big canvas and numbers, points hidden from the score bar — project this and ask the class to predict before every fire.' : 'Demo tip: start with Projectile Motion, fire once at 45°, then ask the class to predict what happens at 30° before you fire again.';
  });
  // offline: cache the site so it works again on a patchy connection
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
}
