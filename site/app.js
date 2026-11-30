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
    modes:[{k:'intro',label:'Intro',desc:'Just you, the cannon and the target.'},{k:'vectors',label:'Vectors',desc:'Velocity and gravity arrows on the pumpkin.'},{k:'drag',label:'Drag',desc:'Air resistance slows the pumpkin down.'},{k:'lab',label:'Lab',desc:'Set values by dragging — the panel only reads them back.'}] },
  { id:'godot-projectile', title:'3D Projectile Lab (Godot)', subject:'physics', grade:'Class 11 · JEE', guide:'kabir',
    blurb:'The same cannon, now in real 3D — built with the Godot game engine. A 3D cannon on a pedestal, Kabir cheering by the target, real physics collisions, dust and sound.',
    challenge:'Hit the 3D target flag: land within 2.5 m of it in the Godot lab.', tip:'Everything lives inside the 3D lab — angle, speed, launch height, gravity, target and Fire. It needs WebGL and downloads ~38 MB once.',
    modes:[{k:'play',label:'Play 3D',desc:'The full 3D lab, powered by Godot 4.7.2.'}] },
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
    modes:[{k:'intro',label:'Intro',desc:'Drag the point.'},{k:'lab',label:'Lab',desc:'Sine and cosine waves.'}] },
  { id:'skatepark', title:'Energy Skate Park', subject:'physics', grade:'Class 11', guide:'kabir',
    blurb:'Drag a skater onto the track and watch energy swap between kinetic and potential — pie chart, speed and path included.',
    challenge:'With friction at 0, the skater climbs back to (almost) its starting height.', tip:'Drag the skater onto the track — the red dot under the board snaps on. Then try the Loop track.',
    modes:[{k:'intro',label:'Intro',desc:'U-track, skater and pie chart.'},{k:'measure',label:'Measure',desc:'V-track, energy panel and probe.'},{k:'graphs',label:'Graphs',desc:'Energy against position.'},{k:'playground',label:'Playground',desc:'Build your own skate park.'}] },
  { id:'balancing', title:'Balancing Chemical Equations', subject:'chemistry', grade:'Class 10 · 11', guide:'priya',
    blurb:'Spin the coefficients until the atoms in match the atoms out. Molecules jiggle, the boxes keep score — then play the game.',
    challenge:'Balance Make Ammonia: 1 : 3 : 2.', tip:'Count one element at a time. The atom counts under the boxes tell you which side is short.',
    modes:[{k:'intro',label:'Intro',desc:'Make Ammonia, Separate Water, Combust Methane.'},{k:'equations',label:'Equations',desc:'Six reactions to balance.'},{k:'game',label:'Game',desc:'Levels, stars and a score.'}] },
  { id:'graphinglines', title:'Graphing Lines', subject:'maths', grade:'Class 9 · 10', guide:'meera',
    blurb:'Drag two points on the grid and the line, the rise/run arrows and the formula all follow — snap to whole numbers.',
    challenge:'Make a line with slope exactly 2.', tip:'Drag P1 and P2 — they snap to integer grid points. Slope = rise ÷ run.',
    modes:[{k:'slope',label:'Slope',desc:'Rise over run.'},{k:'slope-intercept',label:'Slope-Intercept',desc:'y = mx + b spinners.'},{k:'point-slope',label:'Point-Slope',desc:'Pivot the line on P1.'},{k:'game',label:'Line Game',desc:'Match the red target line.'}] }
];
const SUBJ = { physics:{label:'Physics', cls:'phys'}, chemistry:{label:'Chemistry', cls:'chem'}, maths:{label:'Maths', cls:'math'} };
/* PhET-style library: sims flagged NEW get a diagonal pink ribbon. */
const NEW_SIMS = ['godot-projectile'];
/* Grade-level tags, parsed from the sim's grade line (Class 9/10/11/12, JEE, MHT CET). */
function simGrades(sim) {
  const g = [], t = sim.grade || '';
  if (/9/.test(t)) g.push('Class 9'); if (/10/.test(t)) g.push('Class 10');
  if (/11/.test(t)) g.push('Class 11'); if (/12/.test(t)) g.push('Class 12');
  if (/JEE/.test(t)) g.push('JEE'); if (/CET/.test(t)) g.push('MHT CET');
  return g;
}
const FILTER = { subjects: [], grades: [], release: 'all', q: '', sort: 'newest', view: 'grid' };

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
    unitcircle: '<rect width="300" height="120" fill="#fffdf4"/><circle cx="150" cy="60" r="46" fill="none" stroke="#b45309" stroke-width="3"/><line x1="150" y1="60" x2="182" y2="20" stroke="#3949ab" stroke-width="3"/><circle cx="182" cy="20" r="6" fill="#c2410c"/>',
    skatepark: '<rect width="300" height="120" fill="#bfe3ff"/><path d="M40 110 Q150 30 260 110" stroke="#616161" stroke-width="10" fill="none"/><circle cx="150" cy="52" r="10" fill="#c2410c"/><path d="M150 62 L150 78 M150 66 L140 74 M150 66 L160 74 M150 78 L144 96 M150 78 L156 96" stroke="#26221a" stroke-width="3"/><text x="150" y="116" font-size="11" fill="#26221a" font-weight="bold">SKATE PARK</text>',
    balancing: '<rect width="300" height="120" fill="#e3f2fd"/><rect x="30" y="30" width="100" height="60" fill="#fff" stroke="#26221a" stroke-width="2"/><rect x="170" y="30" width="100" height="60" fill="#fff" stroke="#26221a" stroke-width="2"/><circle cx="70" cy="60" r="10" fill="#3949ab"/><circle cx="95" cy="60" r="10" fill="#c2410c"/><circle cx="215" cy="60" r="10" fill="#2e7d32"/><text x="150" y="60" font-size="22" fill="#26221a" font-weight="bold">→</text>',
    graphinglines: '<rect width="300" height="120" fill="#fff8e1"/><line x1="150" y1="8" x2="150" y2="112" stroke="#ddd"/><line x1="20" y1="60" x2="280" y2="60" stroke="#ddd"/><path d="M60 100 L240 20" stroke="#26221a" stroke-width="4"/><circle cx="120" cy="80" r="7" fill="#7e57c2"/><circle cx="200" cy="40" r="7" fill="#c0ca33"/>',
    'godot-projectile': '<rect width="300" height="120" fill="#7ec8f7"/><rect y="96" width="300" height="24" fill="#4caf50"/><rect x="48" y="78" width="34" height="18" fill="#1565c0"/><path d="M62 78 L118 40" stroke="#d32f2f" stroke-width="12" stroke-linecap="round"/><path d="M118 38 Q190 4 252 84" stroke="#3949ab" stroke-width="3" fill="none" stroke-dasharray="5 4"/><circle cx="252" cy="84" r="8" fill="#ff9800" stroke="#7a4a00" stroke-width="2"/><rect x="246" y="52" width="4" height="32" fill="#26221a"/><rect x="250" y="52" width="18" height="12" fill="#c2410c"/><text x="150" y="116" font-size="11" fill="#26221a" font-weight="bold">3D · GODOT</text>'
  };
  return '<svg viewBox="0 0 300 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' + (scenes[sim.id] || '') + '</svg>';
}
function renderCards(grid, list) {
  grid.innerHTML = '';
  grid.classList.toggle('list-view', FILTER.view === 'list');
  list.forEach(s => {
    const card = el('article', 'card');
    const ribbon = NEW_SIMS.indexOf(s.id) >= 0 ? '<span class="new-ribbon">NEW!</span>' : '';
    card.innerHTML = '<div class="thumb">' + ribbon + thumbSVG(s) + '<button class="zoom-plus" aria-label="Preview ' + s.title + '" title="Preview">+</button></div><div class="card-body">' +
      '<span class="tag ' + SUBJ[s.subject].cls + '">' + SUBJ[s.subject].label + ' · ' + s.grade + '</span>' +
      '<span class="badges"><span class="badge">HTML5</span><span class="badge">Sound</span><span class="badge">Keyboard</span></span>' +
      '<h3>' + s.title + '</h3><p>' + s.blurb + '</p>' +
      '<a class="open-btn" href="#/' + s.id + '">▶ Play</a></div>';
    grid.appendChild(card);
  });
  if (!grid.children.length) grid.innerHTML = '<p>No sims match those filters. Try clearing a filter — or see the Coverage list for topics we have not built yet.</p>';
}
function renderLibrary(filter, q) {
  const list = SIMS.filter(s => (filter === 'all' || s.subject === filter) && (!q || (s.title + ' ' + s.blurb).toLowerCase().includes(q)));
  const grid = document.getElementById('library'); if (grid) renderCards(grid, list);
  const bg = document.getElementById('browse-grid'); if (bg) renderCards(bg, list);
  const bc = document.getElementById('browse-count');
  if (bc) bc.textContent = list.length + ' of ' + SIMS.length + ' simulations — Physics ' + SIMS.filter(x => x.subject === 'physics').length + ' · Chemistry ' + SIMS.filter(x => x.subject === 'chemistry').length + ' · Maths ' + SIMS.filter(x => x.subject === 'maths').length;
}

/* ---------- PhET-style library: subject rows + filter page ---------- */
function subjectCounts() {
  const c = { physics: 0, chemistry: 0, maths: 0, space: 0 };
  SIMS.forEach(s => {
    c[s.subject] = (c[s.subject] || 0) + 1;
    if (['orbits', 'gravitation', 'projectile', 'godot-projectile'].indexOf(s.id) >= 0) c.space++;
  });
  return c;
}
function renderSubjectRows() {
  const host = document.getElementById('subject-rows'); if (!host) return;
  const rows = [
    { key: 'physics', title: 'Physics', cls: 'phys', list: SIMS.filter(s => s.subject === 'physics') },
    { key: 'chemistry', title: 'Chemistry', cls: 'chem', list: SIMS.filter(s => s.subject === 'chemistry') },
    { key: 'maths', title: 'Maths', cls: 'math', list: SIMS.filter(s => s.subject === 'maths') }
  ];
  host.innerHTML = '';
  rows.forEach(r => {
    const row = el('section', 'subj-row');
    row.innerHTML = '<div class="subj-row-head"><h2>' + r.title + '</h2><a class="explore-more" href="#/browse" data-subj="' + r.key + '">EXPLORE MORE →</a></div><div class="strip"></div>';
    const strip = row.querySelector('.strip');
    r.list.slice(0, 8).forEach(s => {
      const card = el('article', 'strip-card');
      card.innerHTML = '<div class="thumb">' + thumbSVG(s) + '<button class="zoom-plus" aria-label="Preview ' + s.title + '">+</button></div><h3>' + s.title + '</h3>';
      card.addEventListener('click', () => { location.hash = '#/' + s.id; });
      strip.appendChild(card);
    });
    host.appendChild(row);
  });
  host.querySelectorAll('.explore-more').forEach(a => a.addEventListener('click', () => {
    FILTER.subjects = [a.dataset.subj]; FILTER.grades = []; FILTER.release = 'all'; FILTER.q = '';
    if (typeof renderFilterAccordions === 'function') renderFilterAccordions();
    if (typeof applyBrowseFilters === 'function') applyBrowseFilters();
  }));
}
function gradeCounts() {
  const g = { 'Class 9': 0, 'Class 10': 0, 'Class 11': 0, 'Class 12': 0, 'JEE': 0, 'MHT CET': 0 };
  SIMS.forEach(s => simGrades(s).forEach(x => { if (g[x] !== undefined) g[x]++; }));
  return g;
}
function renderFilterAccordions() {
  const host = document.getElementById('filter-acc'); if (!host) return;
  const sc = subjectCounts(), gc = gradeCounts();
  const grp = (title, open, inner) => '<details class="acc"' + (open ? ' open' : '') + '><summary>' + title + '</summary><div class="acc-body">' + inner + '</div></details>';
  const cb = (group, val, label, count, checked, dis) =>
    '<label class="acc-check"><input type="checkbox" data-group="' + group + '" value="' + val + '"' + (checked ? ' checked' : '') + (dis ? ' disabled' : '') + '> ' + label + ' <span class="count">(' + count + ')</span></label>';
  host.innerHTML =
    grp('SUBJECT', true,
      cb('subject', 'physics', 'Physics', sc.physics, FILTER.subjects.indexOf('physics') >= 0) +
      cb('subject', 'chemistry', 'Chemistry', sc.chemistry, FILTER.subjects.indexOf('chemistry') >= 0) +
      cb('subject', 'maths', 'Maths', sc.maths, FILTER.subjects.indexOf('maths') >= 0) +
      cb('subject', 'space', 'Earth & Space', sc.space, FILTER.subjects.indexOf('space') >= 0) +
      cb('subject', 'biology', 'Biology', 0, false, true) + '<p class="note">Biology: not built yet — see Coverage.</p>') +
    grp('GRADE LEVEL', false,
      Object.keys(gc).map(k => cb('grade', k, k, gc[k], FILTER.grades.indexOf(k) >= 0)).join('')) +
    grp('COMPATIBILITY', false,
      cb('compat', 'html5', 'HTML5', SIMS.length, false) + cb('compat', 'keyboard', 'Keyboard', SIMS.length, false) + cb('compat', 'sound', 'Sound', SIMS.length, false) +
      '<p class="note">Every Arjuna sim runs in the browser, works with a keyboard, and has sound with a mute toggle.</p>') +
    grp('RELEASE TYPE', false,
      cb('release', 'new', 'New sims', NEW_SIMS.length, FILTER.release === 'new') +
      cb('release', 'all', 'All sims', SIMS.length, FILTER.release === 'all')) +
    grp('INCLUSIVE FEATURES', false,
      cb('feat', 'sound', 'Sound', SIMS.length, false) + cb('feat', 'keyboard', 'Keyboard / Alternative Input', SIMS.length, false) + cb('feat', 'zoom', 'Pan and Zoom', SIMS.length, false) +
      '<p class="note">All Audio toggle lives in the transport bar of every sim.</p>') +
    grp('LOCALE', false,
      cb('locale', 'en', 'English', SIMS.length, false) + cb('locale', 'mr', 'मराठी', SIMS.length, false) + cb('locale', 'hi', 'हिन्दी', SIMS.length, false) +
      '<p class="note">Home page, guides and tips switch language; sim internals are in English for now.</p>');
  host.querySelectorAll('input[type=checkbox]').forEach(c => c.addEventListener('change', () => {
    const g = c.dataset.group;
    if (g === 'subject') FILTER.subjects = Array.from(host.querySelectorAll('input[data-group=subject]:checked')).map(x => x.value);
    else if (g === 'grade') FILTER.grades = Array.from(host.querySelectorAll('input[data-group=grade]:checked')).map(x => x.value);
    else if (g === 'release') FILTER.release = c.value;
    applyBrowseFilters();
  document.querySelectorAll('.subj-tile').forEach(t => t.addEventListener('click', () => {
    FILTER.subjects = [t.dataset.subj]; FILTER.grades = []; FILTER.release = 'all'; FILTER.q = '';
    renderFilterAccordions(); applyBrowseFilters();
  }));
  const cnt = document.getElementById('counters');
  if (cnt) cnt.textContent = SIMS.length + ' simulations · 3 languages · Class 9–12, JEE & MHT CET · Free — no account, no paywall';
  document.querySelectorAll('.tile-count[data-count]').forEach(el => {
    const sc = subjectCounts(); const k = el.dataset.count;
    el.textContent = (k === 'space' ? sc.space : (sc[k] || 0)) + ' sims';
  });
  const slowRadio = document.getElementById('speed-slow');
  if (slowRadio) slowRadio.addEventListener('change', () => { slowMode = true; const sb = document.getElementById('btn-speed'); if (sb) { sb.setAttribute('aria-pressed', 'true'); sb.textContent = 'Slow motion (½×)'; } });
  document.querySelectorAll('.speed-radios input[name="speed"]').forEach(r => r.addEventListener('change', () => { if (r.id !== 'speed-slow') { slowMode = false; const sb = document.getElementById('btn-speed'); if (sb) { sb.setAttribute('aria-pressed', 'false'); sb.textContent = 'Normal speed'; } } }));
  }));
}
function applyBrowseFilters() {
  let list = SIMS.slice();
  if (FILTER.subjects.length) list = list.filter(s => FILTER.subjects.some(f =>
    f === 'space' ? ['orbits', 'gravitation', 'projectile', 'godot-projectile'].indexOf(s.id) >= 0 : s.subject === f));
  if (FILTER.grades.length) list = list.filter(s => simGrades(s).some(g => FILTER.grades.indexOf(g) >= 0));
  if (FILTER.release === 'new') list = list.filter(s => NEW_SIMS.indexOf(s.id) >= 0);
  if (FILTER.q) list = list.filter(s => (s.title + ' ' + s.blurb).toLowerCase().indexOf(FILTER.q) >= 0);
  if (FILTER.sort === 'az') list.sort((a, b) => a.title.localeCompare(b.title));
  else if (FILTER.sort === 'za') list.sort((a, b) => b.title.localeCompare(a.title));
  else if (FILTER.sort === 'newest') list.sort((a, b) => (NEW_SIMS.indexOf(b.id) >= 0) - (NEW_SIMS.indexOf(a.id) >= 0));
  const grid = document.getElementById('browse-grid'); if (grid) renderCards(grid, list);
  const rc = document.getElementById('results-count');
  if (rc) rc.textContent = list.length + ' result' + (list.length === 1 ? '' : 's');
}
/* Draggable toolbox (PhET): a blue Time/Range/Height box and a yellow tape
   measure the learner can drag into the scene. Opt-in, never in the way. */
function initToolbox() {
  const stage = document.querySelector('.stage'); if (!stage || document.getElementById('tb-float')) return;
  stage.style.position = 'relative';
  const box = el('div', 'tb-float'); box.id = 'tb-float';
  box.innerHTML = '<div class="tb-item tb-trh" id="tb-trh"><b>Time · Range · Height</b><span id="tb-trh-val">Fire once to fill this in.</span></div>' +
    '<div class="tb-item tb-tape" id="tb-tape"><b>📏 Tape</b><span id="tb-tape-val">drag me across the scene</span></div>';
  stage.appendChild(box);
  box.querySelectorAll('.tb-item').forEach(item => {
    item.addEventListener('pointerdown', e => {
      const r = stage.getBoundingClientRect(), ir = item.getBoundingClientRect();
      const dx = e.clientX - ir.left, dy = e.clientY - ir.top;
      const move = ev => { item.style.left = Math.max(0, Math.min(r.width - ir.width, ev.clientX - r.left - dx)) + 'px'; item.style.top = Math.max(0, Math.min(r.height - ir.height, ev.clientY - r.top - dy)) + 'px'; };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
      e.preventDefault();
    });
  });
}
/* Magnifier zoom (PhET, top-left of the stage): − / + rescale the scene. */
let zoomLevel = 1;
function applyZoom() {
  const cv = document.getElementById('canvas');
  if (cv) { cv.style.width = Math.round(zoomLevel * 100) + '%'; cv.style.maxWidth = 'none'; }
  const z = document.getElementById('zoom-level'); if (z) z.textContent = Math.round(zoomLevel * 100) + '%';
}

/* ---------- router & sim shell ---------- */
let current = null, raf = null;
function stopLoop() { if (raf) cancelAnimationFrame(raf); raf = null; }
function route() {
  stopLoop();
  const hash = location.hash || '#/';
  const home = document.getElementById('view-home'), browse = document.getElementById('view-browse'), simv = document.getElementById('view-sim');
  if (hash === '#/browse' || hash === '#browse') {
    home.hidden = true; browse.hidden = false; simv.hidden = true; current = null; applyBrowseFilters(); return;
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
/* PhET-style control row: label + TYPEABLE numeric box on the right, slider
   with ◀ ▶ steppers at both ends, endpoint labels underneath. Every change
   updates all linked views immediately — no Apply step. */
function sliderRow(label, min, max, step, val, unit, oninput) {
  const d = el('div', 'ctl');
  d.innerHTML = '<label><span>' + label + '</span><span class="valbox"><input type="number" class="numbox" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" aria-label="' + label + ' value"><output>' + val + ' ' + unit + '</output></span></label>' +
    '<div class="ctl-row"><button type="button" class="step-btn" aria-label="Decrease ' + label + '">◀</button>' +
    '<input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '">' +
    '<button type="button" class="step-btn" aria-label="Increase ' + label + '">▶</button></div>' +
    '<div class="endpoints"><span>' + min + ' ' + unit + '</span><span>' + max + ' ' + unit + '</span></div>';
  const inp = d.querySelector('input[type=range]'), out = d.querySelector('output'), num = d.querySelector('.numbox');
  const setVal = v => {
    v = Math.max(min, Math.min(max, v));
    inp.value = String(v); num.value = String(v); out.textContent = v + ' ' + unit;
    if (typeof Sound !== 'undefined') Sound.tick(); oninput(parseFloat(v));
  };
  inp.addEventListener('input', () => setVal(parseFloat(inp.value)));
  num.addEventListener('change', () => { const v = parseFloat(num.value); if (isFinite(v)) setVal(v); else { num.value = inp.value; } });
  const btns = d.querySelectorAll('.step-btn');
  if (btns[0]) btns[0].addEventListener('click', () => glideTo(inp, out, Math.max(min, parseFloat(inp.value) - step), unit, v => { num.value = String(v); oninput(v); }));
  if (btns[1]) btns[1].addEventListener('click', () => glideTo(inp, out, Math.min(max, parseFloat(inp.value) + step), unit, v => { num.value = String(v); oninput(v); }));
  return d;
}
/* PhET spinner box: ▲▼ triangles stepping an exact integer (balancing equations). */
function spinnerRow(label, val, min, max, oninput) {
  const d = el('div', 'ctl');
  d.innerHTML = '<label><span>' + label + '</span></label><div class="spinner"><button type="button" aria-label="Increase ' + label + '">▲</button><span class="spin-val" role="status">' + val + '</span><button type="button" aria-label="Decrease ' + label + '">▼</button></div>';
  const vEl = d.querySelector('.spin-val');
  let v = val;
  const set = nv => { v = Math.max(min, Math.min(max, nv)); vEl.textContent = String(v); oninput(v); };
  const btns = d.querySelectorAll('button');
  btns[0].addEventListener('click', () => set(v + 1));
  btns[1].addEventListener('click', () => set(v - 1));
  d.setValue = set;
  return d;
}
/* PhET radio row: Total / Components style choice. */
function radioRow(label, options, val, onchg) {
  const d = el('div', 'ctl');
  d.innerHTML = '<label><span>' + label + '</span></label><div class="radios" role="radiogroup" aria-label="' + label + '">' +
    options.map(o => '<label class="radio-opt"><input type="radio" name="rr-' + label.replace(/[^a-z0-9]/gi, '') + '" value="' + o[1] + '"' + (String(o[1]) === String(val) ? ' checked' : '') + '> ' + o[0] + '</label>').join('') + '</div>';
  d.querySelectorAll('input[type=radio]').forEach(r => r.addEventListener('change', () => onchg(r.value)));
  return d;
}
/* Transport state: PhET's Step button is enabled ONLY while paused. */
let pausedState = true;
function setPaused(v) {
  pausedState = !!v;
  const sb = document.getElementById('btn-step');
  if (sb) { sb.disabled = !pausedState; sb.classList.toggle('disabled', !pausedState); }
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
  const tb = document.getElementById('tb-trh-val');
  if (tb) {
    const pick = k => { const r = list.find(x => x[0] === k); return r ? r[1] + ' ' + (r[2] || '') : '—'; };
    tb.textContent = 'Time ' + pick('Flight time') + ' · Range ' + pick('Range') + ' · Height ' + pick('Max height');
  }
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
    const b = el('button', 'bb-tab');
    b.innerHTML = '<span class="bb-thumb">' + thumbSVG(sim) + '</span><span>' + m.label + '</span>';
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
  sim.modes.forEach((m, i) => {
    const b = el('button', 'mode-tile' + (i === 0 ? ' big' : ''));
    b.innerHTML = '<span class="tile-thumb">' + thumbSVG(sim) + '</span>' +
      '<span class="tile-body"><h3>' + m.label + '</h3><p>' + m.desc + '</p></span>';
    b.addEventListener('click', () => enter(m.k));
    tiles.appendChild(b);
  });
}
function openSim(sim) {
  current = sim;
  // Leaving the Godot 3D lab: remove its iframe and bring back the 2D stage.
  const gf = document.getElementById('godot-frame'); if (gf) gf.remove();
  const cv0 = document.getElementById('canvas'); if (cv0) cv0.style.display = '';
  document.querySelectorAll('.transport, .readouts').forEach(e => { e.style.display = ''; });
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

/* ---------- PROJECTILE — PhET screens: Intro / Vectors / Drag / Lab ----------
   Rebuilt to the PhET study (2026-11-30). Original Arjuna code/art/text.
   Scene: blue sky, dark-grey road with yellow dashed centre line, green grass
   below, red/yellow cannon on a grey circular platform, scale man, red/white
   target ring. Blue dotted trajectory persists until erased; a small blue
   readout box (Time / Range / Height) appears after every shot.
   Defaults per screen, exactly as studied:
     Intro:   10 m platform, 15 m/s, 0°, target 15.0 m, Pumpkin 5 kg / 0.37 m,
              Air Resistance off (Drag Coefficient 0.60 greyed)
     Vectors: ground, 80°, 18 m/s, Cannonball, Air Resistance ON, Drag 0.47
     Drag:    like Vectors + Drag Coefficient slider, Altitude, Diameter/Mass
     Lab:     read-only Initial Values panel; Mass 17.60 kg (1–31),
              Diameter 0.18 m, Gravity 9.81, Altitude 0 m greyed
   The user's earlier bug stays fixed: launch height 0–20 m (slider + drag
   the cannon vertically) and h-inclusive physics:
     T = (u.sin + sqrt((u.sin)^2 + 2 g h)) / g,  R = u.cos * T,
     Hmax = h + (u.sin)^2 / 2g.  h=0: 25 m/s, 45 deg, 9.8 -> 63.78/15.94/3.61
     h=10: same shot -> 72.56/25.94/4.10 (verified by calculation). */
function buildProjectile(sim) {
  const PROJECTILES = {
    pumpkin: { name: 'Pumpkin', mass: 5, dia: 0.37, col: '#ff9800' },
    cannonball: { name: 'Cannonball', mass: 5, dia: 0.8, col: '#37474f' },
    golfball: { name: 'Golf Ball', mass: 0.045, dia: 0.043, col: '#f5f5f5' },
    bowling: { name: 'Bowling Ball', mass: 7.3, dia: 0.22, col: '#7b1fa2' }
  };
  const st = { u: 15, ang: 0, g: 9.8, h: 10, target: 15, mass: 5, dia: 0.37, proj: 'pumpkin',
    dragK: 0.6, drag: false, altitude: 0, vecMode: 'total', accMode: 'total',
    showVel: false, showAcc: false, showForce: false,
    shots: [], ball: null, t: 0, playing: false, flash: 0, dustT: null, dustX: 0,
    lastReadout: null, mode: 'intro' };
  const W = 720, H = 420, roadY = 330, ground = 360, ox = 70, oy = ground;
  const pred = () => ArjunaCalc.projectile(st.u, st.ang, st.g, st.h);
  const scale = () => { const p = pred(); return Math.min(6.2, (W - 140) / Math.max(p.R, st.target + 8, 30), 300 / Math.max(p.H, 25)); };
  const pivot = () => ({ x: ox, y: oy - st.h * scale() - 14 });
  const ui = {}; // named control references (no index-based access)
  function fire() {
    if (typeof Sound !== 'undefined') { Sound.boom(); Sound.whoosh(); }
    st.ball = { x: 0, y: st.h, vx: st.u * Math.cos(st.ang * Math.PI / 180), vy: st.u * Math.sin(st.ang * Math.PI / 180), trail: [[0, st.h]] };
    st.t = 0; st.playing = true; st.flash = 6; setPaused(false);
    document.getElementById('btn-play').textContent = '⏸ Pause';
  }
  function draw() {
    const c = ctxOf(), s = scale(), p = pred(), pv = pivot();
    const tNow = nowSec();
    // sky, sun, clouds
    c.fillStyle = '#7ec8f7'; c.fillRect(0, 0, W, roadY);
    c.fillStyle = '#ffd54f'; c.beginPath(); c.arc(620, 56, 26, 0, 7); c.fill();
    c.strokeStyle = 'rgba(255,213,79,.8)'; c.lineWidth = 3;
    for (let i = 0; i < 8; i++) { const a = tNow * 0.15 + i * Math.PI / 4; c.beginPath(); c.moveTo(620 + Math.cos(a) * 32, 56 + Math.sin(a) * 32); c.lineTo(620 + Math.cos(a) * 42, 56 + Math.sin(a) * 42); c.stroke(); }
    drawClouds(c, tNow, W);
    // dark-grey road with yellow dashed centre line, green grass below
    c.fillStyle = '#4a4a4a'; c.fillRect(0, roadY, W, ground - roadY);
    c.fillStyle = '#ffd54f';
    for (let x = 0; x < W; x += 44) c.fillRect(x, roadY + 13, 24, 4);
    c.fillStyle = '#4caf50'; c.fillRect(0, ground, W, H - ground);
    c.fillStyle = '#388e3c'; c.fillRect(0, ground, W, 6);
    // height ruler 0–20 m
    c.fillStyle = '#26221a'; c.font = 'bold 12px sans-serif'; c.fillText('height', 18, ground - 20 * s - 8);
    c.strokeStyle = '#26221a'; c.lineWidth = 2; c.beginPath(); c.moveTo(34, ground); c.lineTo(34, ground - 20 * s); c.stroke();
    for (let m = 0; m <= 20; m += 5) { const y = ground - m * s; c.fillRect(28, y, 12, 2); c.font = '11px sans-serif'; c.fillText(m + ' m', 44, y + 4); }
    // distance ruler + "0 m" at the cannon
    c.fillStyle = '#26221a'; c.font = '12px sans-serif';
    for (let m = 0; m <= 90; m += 10) { const x = ox + m * s; if (x > W - 20) break; c.fillRect(x, ground, 1, 8); c.fillText(m + ' m', x - 10, ground + 22); }
    c.fillStyle = '#26221a'; c.font = 'bold 12px sans-serif'; c.fillText('0 m', ox - 8, ground + 22);
    // target: red-white rings + flag (draggable), labelled with its distance
    const tx = ox + st.target * s;
    drawShadow(c, ox, ground + 2, 30); drawShadow(c, tx, ground + 2, 18); drawShadow(c, tx + 44, ground + 2, 8);
    c.fillStyle = '#fff'; c.beginPath(); c.arc(tx, ground - 4, 16, 0, 7); c.fill();
    c.fillStyle = '#d32f2f'; c.beginPath(); c.arc(tx, ground - 4, 11, 0, 7); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(tx, ground - 4, 5, 0, 7); c.fill();
    c.strokeStyle = '#26221a'; c.beginPath(); c.moveTo(tx + 16, ground - 4); c.lineTo(tx + 16, ground - 42); c.stroke();
    c.fillStyle = '#c2410c'; c.fillRect(tx + 16, ground - 42, 22, 14); c.fillStyle = '#fff'; c.font = 'bold 10px sans-serif'; c.fillText('TARGET', tx + 18, ground - 32);
    c.fillStyle = '#26221a'; c.font = 'bold 12px sans-serif'; c.fillText(fmt(st.target, 1) + ' m', tx - 14, ground + 38);
    // scale man next to target
    c.strokeStyle = '#26221a'; c.lineWidth = 2;
    c.beginPath(); c.arc(tx + 44, ground - 34, 5, 0, 7); c.stroke();
    c.beginPath(); c.moveTo(tx + 44, ground - 29); c.lineTo(tx + 44, ground - 12); c.moveTo(tx + 44, ground - 24); c.lineTo(tx + 36, ground - 18); c.moveTo(tx + 44, ground - 24); c.lineTo(tx + 52, ground - 18); c.moveTo(tx + 44, ground - 12); c.lineTo(tx + 38, ground); c.moveTo(tx + 44, ground - 12); c.lineTo(tx + 50, ground); c.stroke();
    c.fillStyle = '#ff7043'; c.fillRect(tx + 39, ground - 26, 10, 8);
    // old arcs persist for comparison (blue dotted, like PhET)
    st.shots.forEach(sh => {
      c.strokeStyle = 'rgba(57,73,171,.55)'; c.setLineDash([4, 4]); c.beginPath();
      sh.forEach((pt, i) => { const x = ox + pt[0] * s, y = oy - pt[1] * s; i ? c.lineTo(x, y) : c.moveTo(x, y); });
      c.stroke(); c.setLineDash([]);
      const last = sh[sh.length - 1]; c.fillStyle = '#ff9800'; c.beginPath(); c.arc(ox + last[0] * s, oy - last[1] * s, 5, 0, 7); c.fill();
    });
    // pedestal (grows with launch height) + cannon, draggable barrel + height
    c.fillStyle = '#9e9e9e'; c.beginPath(); c.ellipse(ox, ground + 2, 34, 7, 0, 0, 7); c.fill();
    c.fillStyle = '#8d6e63'; c.fillRect(ox - 26, pv.y + 6, 52, ground - (pv.y + 6) + 8);
    c.fillStyle = '#6d4c41'; c.fillRect(ox - 30, ground - 6, 60, 8);
    const th = st.ang * Math.PI / 180;
    c.save(); c.translate(pv.x, pv.y); c.rotate(-th);
    c.fillStyle = '#d32f2f'; c.fillRect(0, -11, 52, 22); c.fillStyle = '#ffd54f'; c.fillRect(0, -11, 52, 7); c.fillStyle = '#7f0000'; c.fillRect(44, -13, 10, 26);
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
      if (st.showVel || st.mode === 'vectors' || st.mode === 'drag') {
        const vx = b.vx, vy = b.vy, vm = Math.hypot(vx, vy) || 1, comp = st.vecMode === 'components';
        c.strokeStyle = '#2e7d32'; c.lineWidth = 3; c.beginPath(); c.moveTo(bx, by); c.lineTo(bx + vx / vm * 46, by - vy / vm * 46); c.stroke();
        if (comp) { c.beginPath(); c.moveTo(bx, by); c.lineTo(bx + vx / vm * 46, by); c.stroke(); c.beginPath(); c.moveTo(bx, by); c.lineTo(bx, by - vy / vm * 46); c.stroke(); }
        c.fillStyle = '#2e7d32'; c.font = '12px sans-serif'; c.fillText('v', bx + vx / vm * 50, by - vy / vm * 50);
      }
      if (st.showAcc) {
        c.strokeStyle = '#fdd835'; c.lineWidth = 3; c.beginPath(); c.moveTo(bx, by); c.lineTo(bx, by + 34); c.stroke();
        c.fillStyle = '#8d6e00'; c.font = '12px sans-serif'; c.fillText('a', bx + 8, by + 30);
      }
      if (st.showForce) {
        c.strokeStyle = '#26221a'; c.lineWidth = 3; c.beginPath(); c.moveTo(bx, by); c.lineTo(bx, by + 44); c.stroke();
        c.fillStyle = '#26221a'; c.font = '12px sans-serif'; c.fillText('F', bx + 8, by + 44);
      }
      c.fillStyle = PROJECTILES[st.proj].col; c.beginPath(); c.arc(bx, by, 9, 0, 7); c.fill(); c.strokeStyle = '#7a4a00'; c.stroke();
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
    // PhET's small blue readout box after a shot: Time / Range / Height
    if (st.lastReadout) {
      const r = st.lastReadout, bx0 = 110, by0 = 14;
      c.fillStyle = '#1565c0'; c.fillRect(bx0, by0, 210, 52);
      c.fillStyle = '#fff'; c.font = 'bold 12px sans-serif';
      c.fillText('Time ' + fmt(r.T, 1) + ' s', bx0 + 10, by0 + 17);
      c.fillText('Range ' + fmt(r.R, 1) + ' m', bx0 + 10, by0 + 33);
      c.fillText('Height ' + fmt(r.H, 1) + ' m', bx0 + 10, by0 + 49);
    }
    setReadouts([['Range', fmt(p.R), 'm'], ['Max height', fmt(p.H), 'm'], ['Flight time', fmt(p.T), 's'], ['Launch height', fmt(st.h, 1), 'm'], ['Gravity', fmt(st.g, 2), 'm/s²']]);
    if (ui.initialVals) ui.initialVals.innerHTML = '<b>Initial Values</b> (read-only — drag the cannon to set them)<br>Height ' + fmt(st.h, 1) + ' m · Angle ' + st.ang + '° · Speed ' + st.u + ' m/s';
  }
  function step() {
    if (!st.playing) return;
    const dt = (slowMode ? 0.5 : 1) / 60, b = st.ball; if (!b) return;
    const kd = st.drag ? st.dragK / st.mass : 0, sp = Math.hypot(b.vx, b.vy);
    const ax = -kd * sp * b.vx, ay = -st.g - kd * sp * b.vy;
    b.vx += ax * dt; b.vy += ay * dt; b.x += b.vx * dt; b.y += b.vy * dt; st.t += dt;
    b.trail.push([b.x, Math.max(0, b.y)]);
    if (b.y <= 0 && st.t > 0.05) {
      b.y = 0; st.playing = false; setPaused(true);
      if (typeof Sound !== 'undefined') Sound.thud();
      st.dustT = nowSec(); st.dustX = b.x;
      document.getElementById('btn-play').textContent = '▶ Fire again';
      st.shots.push(b.trail.slice());
      const land = b.x, hit = Math.abs(land - st.target) <= 1;
      st.lastReadout = { T: st.t, R: land, H: Math.max.apply(null, b.trail.map(pt => pt[1])) };
      if (hit) win(sim, 'Bullseye! The ' + PROJECTILES[st.proj].name + ' landed ' + fmt(land) + ' m — right on the target.');
      else { Game.miss(); setTip(Math.abs(land - st.target) < 6 ? 'So close — ' + fmt(land) + ' m! Nudge the speed a little and fire again.' : 'It landed at ' + fmt(land) + ' m. The target is at ' + fmt(st.target) + ' m — change the angle, speed or height.', 'think'); }
    }
  }
  function loop() { step(); draw(); if (current === sim) raf = requestAnimationFrame(loop); }
  stepFn = () => { if (!st.ball) { setTip('Fire once first, then Step moves it one frame at a time.'); return; } const was = st.playing; st.playing = true; step(); st.playing = was; draw(); };
  eraseFn = () => { st.shots = []; st.ball = null; st.playing = false; st.lastReadout = null; setPaused(true); document.getElementById('btn-play').textContent = '▶ Fire'; draw(); setTip('Old arcs erased — fire again to compare fresh shots.'); };
  function syncRange(name, val, unit) {
    const r = ui[name]; if (r) { const inp = r.querySelector('input[type=range]'), out = r.querySelector('output'), num = r.querySelector('.numbox'); if (inp) inp.value = val; if (out) out.textContent = val + ' ' + unit; if (num) num.value = val; }
  }
  function buildControls() {
    const ctl = document.getElementById('controls'); ctl.innerHTML = '';
    for (const k in ui) delete ui[k];
    const m = st.mode;
    // shared: projectile picker (Intro + Vectors + Drag)
    if (m !== 'lab') {
      const sel = selectRow('Projectile', Object.keys(PROJECTILES).map(k => [PROJECTILES[k].name + ' · ' + PROJECTILES[k].mass + ' kg, ' + PROJECTILES[k].dia + ' m', k]), st.proj, v => {
        st.proj = v; const pr = PROJECTILES[v]; st.mass = pr.mass; st.dia = pr.dia;
        if (ui.mass) syncRange('mass', st.mass, 'kg');
        if (ui.dia) syncRange('dia', st.dia, 'm');
      });
      ctl.appendChild(sel);
    }
    if (m === 'lab') {
      const iv = el('div', 'initial-values'); iv.innerHTML = '';
      ctl.appendChild(iv); ui.initialVals = iv;
      ctl.appendChild(sliderRow('Mass', 1, 31, 0.1, st.mass, 'kg', v => { st.mass = v; }));
      ctl.appendChild(sliderRow('Diameter', 0.1, 1, 0.01, st.dia, 'm', v => { st.dia = v; }));
      ui.gravity = sliderRow('Gravity', 1.6, 25, 0.1, st.g, 'm/s²', v => { st.g = v; syncGravSelect(); }); ctl.appendChild(ui.gravity);
      const gravSel = selectRow('Gravity — planet', [['Earth · 9.8 m/s²', '9.8'], ['Moon · 1.62 m/s²', '1.62'], ['Mars · 3.71 m/s²', '3.71'], ['Jupiter · 24.79 m/s²', '24.79'], ['Custom', 'custom']], '9.8', v => {
        if (v !== 'custom') { st.g = parseFloat(v); syncRange('gravity', st.g, 'm/s²'); }
      });
      ctl.appendChild(gravSel); ui.gravSel = gravSel;
      ctl.appendChild(checkRow('Air resistance', st.drag, v => { st.drag = v; }));
      const alt = el('p', 'note', 'Altitude: 0 m (sea level) — greyed out, like PhET’s Lab. Drag Coefficient: ' + st.dragK + ' (set in the Drag screen).');
      ctl.appendChild(alt);
      ctl.appendChild(el('p', 'note', 'No angle or speed panel here — set the initial values by dragging the cannon barrel and the cannon itself.'));
    } else {
      ui.angle = sliderRow('Launch angle', 5, 85, 1, st.ang, '°', v => { st.ang = v; }); ctl.appendChild(ui.angle);
      ui.speed = sliderRow('Initial speed', 5, 40, 1, st.u, 'm/s', v => { st.u = v; }); ctl.appendChild(ui.speed);
      ui.height = sliderRow('Launch height — raise the cannon!', 0, 20, 0.5, st.h, 'm', v => { st.h = v; }); ctl.appendChild(ui.height);
      ui.gravity = sliderRow('Gravity', 1.6, 25, 0.1, st.g, 'm/s²', v => { st.g = v; syncGravSelect(); }); ctl.appendChild(ui.gravity);
      const gravSel = selectRow('Gravity — planet', [['Earth · 9.8 m/s²', '9.8'], ['Moon · 1.62 m/s²', '1.62'], ['Mars · 3.71 m/s²', '3.71'], ['Jupiter · 24.79 m/s²', '24.79'], ['Custom', 'custom']], '9.8', v => {
        if (v !== 'custom') { st.g = parseFloat(v); syncRange('gravity', st.g, 'm/s²'); }
      });
      ctl.appendChild(gravSel); ui.gravSel = gravSel;
      ui.target = sliderRow('Target distance — drag the flag too', 5, 90, 1, st.target, 'm', v => { st.target = v; }); ctl.appendChild(ui.target);
      ui.mass = sliderRow(m === 'vectors' ? 'Mass (Cannonball)' : 'Mass', m === 'vectors' ? 1 : 0.5, m === 'vectors' ? 10 : 10, 0.5, st.mass, 'kg', v => { st.mass = v; }); ctl.appendChild(ui.mass);
      ui.dia = sliderRow('Diameter', 0.1, 1, 0.01, st.dia, 'm', v => { st.dia = v; }); ctl.appendChild(ui.dia);
      if (m === 'intro') {
        ctl.appendChild(checkRow('Air resistance', st.drag, v => { st.drag = v; if (ui.dragK) { const inp = ui.dragK.querySelector('input[type=range]'); if (inp) inp.disabled = !v; ui.dragK.classList.toggle('greyed', !v); } }));
        ui.dragK = sliderRow('Drag Coefficient', 0, 1, 0.01, st.dragK, '', v => { st.dragK = v; }); ctl.appendChild(ui.dragK);
        if (!st.drag) { const inp = ui.dragK.querySelector('input[type=range]'); if (inp) inp.disabled = true; ui.dragK.classList.add('greyed'); }
        ctl.appendChild(radioRow('Velocity Vectors', [['Total', 'total'], ['Components', 'components']], st.vecMode, v => { st.vecMode = v; st.showVel = true; }));
        ctl.appendChild(radioRow('Acceleration Vectors', [['Total', 'total'], ['Components', 'components']], st.accMode, v => { st.accMode = v; st.showAcc = true; }));
      } else if (m === 'vectors') {
        ctl.appendChild(checkRow('Air resistance', st.drag, v => { st.drag = v; }));
        ctl.appendChild(el('p', 'note', 'Drag Coefficient: ' + st.dragK + ' (change it on the Drag screen).'));
        ctl.appendChild(checkRow('Velocity Vectors (green arrow)', st.showVel, v => { st.showVel = v; }));
        ctl.appendChild(checkRow('Acceleration Vectors (yellow arrow)', st.showAcc, v => { st.showAcc = v; }));
        ctl.appendChild(checkRow('Force Vectors (black arrow)', st.showForce, v => { st.showForce = v; }));
      } else if (m === 'drag') {
        ui.dragK = sliderRow('Drag Coefficient', 0, 1, 0.01, st.dragK, '', v => { st.dragK = v; }); ctl.appendChild(ui.dragK);
        ui.alt = sliderRow('Altitude', 0, 3000, 100, st.altitude, 'm', v => { st.altitude = v; }); ctl.appendChild(ui.alt);
        ctl.appendChild(checkRow('Velocity Vectors (green arrow)', st.showVel, v => { st.showVel = v; }));
        ctl.appendChild(checkRow('Force Vectors (black arrow)', st.showForce, v => { st.showForce = v; }));
        ctl.appendChild(el('p', 'note', 'Air resistance is always on here — that is the point of this screen.'));
      }
    }
    ctl.appendChild(el('p', 'note', 'Keyboard: click the canvas, then ↑ ↓ change angle, ← → change speed, Space fires. Sliders also work with arrow keys when focused.'));
  }
  function syncGravSelect() { const sel = ui.gravSel && ui.gravSel.querySelector('select'); if (!sel) return; const match = ['9.8', '1.62', '3.71', '24.79'].find(x => Math.abs(parseFloat(x) - st.g) < 0.01); sel.value = match || 'custom'; }
  function applyMode(k) {
    st.mode = k; st.ball = null; st.playing = false; st.shots = []; st.lastReadout = null; setPaused(true);
    document.getElementById('btn-play').textContent = '▶ Fire';
    if (k === 'intro') { Object.assign(st, { h: 10, u: 15, ang: 0, target: 15, proj: 'pumpkin', mass: 5, dia: 0.37, drag: false, dragK: 0.6, showVel: false, showAcc: false, showForce: false, g: 9.8 }); }
    if (k === 'vectors') { Object.assign(st, { h: 0, u: 18, ang: 80, target: 15, proj: 'cannonball', mass: 5, dia: 0.8, drag: true, dragK: 0.47, showVel: false, showAcc: false, showForce: false, g: 9.8 }); }
    if (k === 'drag') { Object.assign(st, { h: 0, u: 18, ang: 80, target: 15, proj: 'cannonball', mass: 5, dia: 0.8, drag: true, dragK: 0.47, showVel: false, showAcc: false, showForce: false, g: 9.8, altitude: 0 }); }
    if (k === 'lab') { Object.assign(st, { h: 0, u: 18, ang: 80, target: 15, proj: 'cannonball', mass: 17.6, dia: 0.18, drag: false, dragK: 0.47, showVel: false, showAcc: false, showForce: false, g: 9.81 }); }
    buildControls();
    setTip(k === 'lab' ? 'Lab: set the initial values by dragging the cannon and the barrel — the panel above only reads them back.' : sim.tip);
    draw();
  }
  document.getElementById('btn-play').onclick = () => { if (st.playing) { st.playing = false; setPaused(true); document.getElementById('btn-play').textContent = '▶ Resume'; } else fire(); };
  document.getElementById('btn-reset').onclick = () => { applyMode(st.mode); document.getElementById('winbox').classList.remove('show'); setTip(sim.tip); };
  document.getElementById('btn-challenge').onclick = () => { setTip('Challenge: land within 1.0 m of the flag at ' + fmt(st.target) + ' m. Hint: 45° gives the longest range from the ground — for a shorter target, lower the speed. Raising the height adds range too!'); };
  const cv = canvas(); cv.tabIndex = 0;
  cv.onkeydown = e => {
    if (e.key === 'ArrowUp') { st.ang = Math.min(85, st.ang + 1); syncRange('angle', st.ang, '°'); e.preventDefault(); }
    else if (e.key === 'ArrowDown') { st.ang = Math.max(5, st.ang - 1); syncRange('angle', st.ang, '°'); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { st.u = Math.min(40, st.u + 1); syncRange('speed', st.u, 'm/s'); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { st.u = Math.max(5, st.u - 1); syncRange('speed', st.u, 'm/s'); e.preventDefault(); }
    else if (e.key === ' ') { if (!st.playing) fire(); e.preventDefault(); }
  };
  // drag: barrel = aim, cannon base = raise/lower, flag = move target
  cv.onpointerdown = e => {
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * 720 / r.width, y = (e.clientY - r.top) * 420 / r.height;
    const s = scale(), pv = pivot(), tx = ox + st.target * s;
    const dist = Math.hypot(x - pv.x, y - pv.y);
    if (Math.abs(x - tx) < 30 && y > ground - 55) {
      const move = ev => { const mx = (ev.clientX - r.left) * 720 / r.width; st.target = Math.max(5, Math.min(90, Math.round((mx - ox) / s))); syncRange('target', st.target, 'm'); };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
      addEventListener('pointermove', move); addEventListener('pointerup', up); return;
    }
    if (dist < 36) {
      const move = ev => { const my = (ev.clientY - r.top) * 420 / r.height; st.h = Math.max(0, Math.min(20, Math.round(((ground - my) / s) * 2) / 2)); syncRange('height', st.h, 'm'); };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
      addEventListener('pointermove', move); addEventListener('pointerup', up); return;
    }
    if (dist < 100) {
      const move = ev => { const mx = (ev.clientX - r.left) * 720 / r.width, my = (ev.clientY - r.top) * 420 / r.height; st.ang = Math.max(0, Math.min(85, Math.round(Math.atan2(pv.y - my, mx - pv.x) * 180 / Math.PI))); syncRange('angle', st.ang, '°'); };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up);
        const snapped = Math.max(0, Math.min(85, Math.round(st.ang / 5) * 5));
        if (snapped !== st.ang && ui.angle) { const inp = ui.angle.querySelector('input[type=range]'), out = ui.angle.querySelector('output'); if (inp && out) glideTo(inp, out, snapped, '°', v => { st.ang = v; }); }
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    }
  };
  setTheory('<details open><summary>Theory — in one breath</summary><p>From height <code>h</code>: time <code>T = (u·sinθ + √((u·sinθ)² + 2gh)) / g</code>, range <code>R = u·cosθ · T</code>, top <code>H = h + (u·sinθ)² / 2g</code>. Higher launch = longer flight = longer range. 45° gives maximum range only from the ground.</p></details><details><summary>Check it yourself</summary><p>u = 25 m/s, θ = 45°, g = 9.8 → h = 0 m: R = 63.78 m, H = 15.94 m, T = 3.61 s. h = 10 m: R = 72.56 m, H = 25.94 m, T = 4.10 s. On the Moon (g = 1.62) the same shot flies over 380 m!</p></details><details><summary>Keyboard & drag</summary><p>Click the canvas, then ↑ ↓ aim, ← → speed, Space fires. Drag the cannon base up/down to change height, drag the barrel to aim, drag the flag to move the target.</p></details>');
  modeTiles(sim, mode => { applyMode(mode); loop(); });
  applyMode('intro');
}

/* ---------- PENDULUM — PhET screens: Intro / Energy / Lab ----------
   Rebuilt to the PhET study (2026-11-30). Original Arjuna code/art/text.
   White scene, yellow ruler 0–90 cm, protractor, blue bob "1".
   Intro: Length 0.70 m (0.1–1), Mass 1.00 kg (0.1–1.5), Gravity
   "None–Lots" (mid = Earth) + Earth dropdown, Friction "None–Lots" at None,
   1/2-pendulum selector. Energy: live Energy Graph (KE green, PE blue,
   E_therm orange, E_total black). Lab: Gravity numeric 9.81 m/s² slider
   0–25, Velocity/Acceleration arrows, Period Timer.
   Physics: T = 2π√(L/g) — independent of mass and (small-angle) amplitude. */
function buildPendulum(sim) {
  const st = { L: 0.7, mass: 1.0, g: 9.8, qual: 39, fric: 0, th: 0.6, w: 0,
    L2: 0.7, mass2: 1.0, th2: -0.5, w2: 0, nPend: 1,
    playing: false, mode: 'intro', trace: [], t: 0, heat: 0,
    showVel: false, showAcc: false, energyOpen: true };
  const W = 720, H = 420, px = 360, py = 40, scale = 130;
  const T = () => ArjunaCalc.pendulumPeriod(st.L, st.g);
  function bobPos(L, th) { return { x: px + Math.sin(th) * L * scale, y: py + Math.cos(th) * L * scale }; }
  function draw() {
    const c = ctxOf();
    c.fillStyle = '#fffdf4'; c.fillRect(0, 0, W, H);
    // yellow ruler on the left, 0–90 cm
    c.fillStyle = '#ffd54f'; c.fillRect(24, 30, 16, 300); c.strokeStyle = '#26221a'; c.strokeRect(24, 30, 16, 300);
    c.fillStyle = '#26221a'; c.font = '10px sans-serif';
    for (let i = 0; i <= 9; i++) { c.fillRect(24, 30 + i * 33, 8, 1); c.fillText((90 - i * 10) + ' cm', 44, 34 + i * 33); }
    // wooden stand beam + soft sky
    c.fillStyle = '#8d6e63'; c.fillRect(px - 110, 26, 220, 12);
    c.fillStyle = '#8d6e63'; c.fillRect(px - 6, 38, 12, 8);
    // protractor arc with degree ticks
    c.strokeStyle = '#9e9e9e'; c.beginPath(); c.arc(px, py, 70, 0, Math.PI); c.stroke();
    c.fillStyle = '#26221a'; c.font = '10px sans-serif';
    for (let d = -60; d <= 60; d += 30) { const a = d * Math.PI / 180; c.beginPath(); c.moveTo(px + Math.sin(a) * 62, py + Math.cos(a) * 62); c.lineTo(px + Math.sin(a) * 70, py + Math.cos(a) * 70); c.stroke(); c.fillText(Math.abs(d) + '°', px + Math.sin(a) * 82 - 8, py + Math.cos(a) * 82 + 3); }
    // dashed vertical below the pivot
    c.strokeStyle = '#3949ab'; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(px, py); c.lineTo(px, py + st.L * scale + 30); c.stroke(); c.setLineDash([]);
    const drawBob = (L, th, mass, label, col) => {
      const b = bobPos(L, th);
      c.strokeStyle = '#26221a'; c.lineWidth = 2; c.beginPath(); c.moveTo(px, py); c.lineTo(b.x, b.y); c.stroke();
      c.fillStyle = col; c.beginPath(); c.arc(b.x, b.y, 22, 0, 7); c.fill();
      c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.arc(b.x - 7, b.y - 7, 7, 0, 7); c.fill();
      c.fillStyle = '#fff'; c.font = 'bold 16px Georgia'; c.textAlign = 'center'; c.fillText(label, b.x, b.y + 6); c.textAlign = 'left';
      drawShadow(c, b.x, py + L * scale + 30, 20 * Math.max(0.4, 1 - Math.abs(Math.sin(th)) * 0.4));
      return b;
    };
    const b1 = drawBob(st.L, st.th, st.mass, '1', '#3949ab');
    let b2 = null;
    if (st.nPend === 2) b2 = drawBob(st.L2, st.th2, st.mass2, '2', '#7e57c2');
    c.fillStyle = '#26221a'; c.font = '13px sans-serif'; c.fillText('θ = ' + fmt(st.th * 180 / Math.PI, 1) + '°', px + 84, py + 10);
    // Lab: velocity (green) + acceleration (yellow) arrows on bob 1
    if (st.mode === 'lab' && st.showVel) {
      const v = st.w * st.L * scale;
      c.strokeStyle = '#2e7d32'; c.lineWidth = 3; c.beginPath(); c.moveTo(b1.x, b1.y); c.lineTo(b1.x + Math.cos(st.th) * v * 0.4, b1.y - Math.sin(st.th) * v * 0.4); c.stroke();
      c.fillStyle = '#2e7d32'; c.font = '12px sans-serif'; c.fillText('v', b1.x + Math.cos(st.th) * v * 0.4 + 4, b1.y - Math.sin(st.th) * v * 0.4);
    }
    if (st.mode === 'lab' && st.showAcc) {
      const a = -st.g * Math.sin(st.th);
      c.strokeStyle = '#fdd835'; c.lineWidth = 3; c.beginPath(); c.moveTo(b1.x, b1.y); c.lineTo(b1.x - Math.sin(st.th) * a * 3, b1.y + Math.cos(st.th) * a * 3); c.stroke();
      c.fillStyle = '#8d6e00'; c.font = '12px sans-serif'; c.fillText('a', b1.x - Math.sin(st.th) * a * 3 + 4, b1.y + Math.cos(st.th) * a * 3);
    }
    // Energy Graph panel (Energy screen, collapsible via the control below)
    if (st.mode === 'energy' && st.energyOpen) {
      const PE2 = (1 - Math.cos(st.th)) / (1 - Math.cos(0.6));
      const KE = Math.max(0, 1 - PE2);
      const tot = KE + PE2 + st.heat;
      const bx0 = 480, by0 = 300, bw = 180;
      c.fillStyle = '#fff'; c.strokeStyle = '#26221a'; c.lineWidth = 1.5; c.strokeRect(bx0 - 8, by0 - 30, bw + 60, 150);
      c.fillStyle = '#26221a'; c.font = 'bold 13px sans-serif'; c.fillText('Energy Graph — Mass 1', bx0, by0 - 14);
      [['KE', KE, '#2e7d32'], ['PE', PE2, '#3949ab'], ['E_therm', Math.min(1, st.heat), '#ef6c00'], ['E_total', Math.min(1, tot), '#26221a']].forEach((b, i) => {
        c.fillStyle = '#eee'; c.fillRect(bx0, by0 + i * 26, bw, 16);
        c.fillStyle = b[2]; c.fillRect(bx0, by0 + i * 26, bw * Math.min(1, b[1]), 16);
        c.fillStyle = '#26221a'; c.font = '12px sans-serif'; c.fillText(b[0], bx0 + bw + 6, by0 + i * 26 + 13);
      });
      c.fillStyle = '#26221a'; c.font = '12px sans-serif'; c.fillText('Heat grows only if friction is on.', bx0, by0 + 116);
    }
    if (st.mode === 'lab') {
      c.strokeStyle = '#3949ab'; c.beginPath();
      st.trace.forEach((p, i) => { const x = 470 + i * 2, y = 300 - p * 40; i ? c.lineTo(x, y) : c.moveTo(x, y); });
      c.stroke();
      c.fillStyle = '#26221a'; c.font = '12px sans-serif'; c.fillText('Period trace — angle over time', 470, 270);
      c.fillText('Period Timer: ' + fmt(st.t, 1) + ' s elapsed', 470, 288);
    }
    setReadouts([['Period', fmt(T()), 's'], ['Length', fmt(st.L, 2), 'm'], ['Angle', fmt(st.th * 180 / Math.PI, 1), '°'], ['Gravity', fmt(st.g, 1), 'm/s²']]);
  }
  function step() {
    if (!st.playing) return;
    const dt = (slowMode ? 0.5 : 1) / 60;
    const damp = 1 - st.fric * 0.02;
    const prevTh = st.th;
    st.w += -(st.g / st.L) * Math.sin(st.th) * dt;
    if (prevTh !== 0 && Math.sign(st.th) !== Math.sign(prevTh) && typeof Sound !== 'undefined') Sound.pendulumTick();
    st.w *= damp; st.th += st.w * dt; st.t += dt;
    if (st.nPend === 2) { st.w2 += -(st.g / st.L2) * Math.sin(st.th2) * dt; st.w2 *= damp; st.th2 += st.w2 * dt; }
    if (st.fric > 0) st.heat = Math.min(1, st.heat + st.fric * 0.0004);
    st.trace.push(st.th); if (st.trace.length > 110) st.trace.shift();
    if (Math.abs(T() - 2) <= 0.05 && st.t > 1) {
      st.playing = false; setPaused(true);
      win(sim, 'Perfect period! T = ' + fmt(T()) + ' s — exactly 2 seconds a swing.');
    }
  }
  function loop() { step(); draw(); if (current === sim) raf = requestAnimationFrame(loop); }
  stepFn = () => { const was = st.playing; st.playing = true; step(); st.playing = was; draw(); };
  function buildControls() {
    const ctl = document.getElementById('controls'); ctl.innerHTML = '';
    const m = st.mode;
    ctl.appendChild(sliderRow('Length 1', 0.1, 1, 0.01, st.L, 'm', v => { st.L = v; }));
    ctl.appendChild(sliderRow('Mass 1', 0.1, 1.5, 0.05, st.mass, 'kg', v => { st.mass = v; }));
    if (m === 'lab') {
      ctl.appendChild(sliderRow('Gravity', 0, 25, 0.1, st.g, 'm/s²', v => { st.g = v; }));
      ctl.appendChild(selectRow('Gravity — planet', [['Earth · 9.8', '9.8'], ['Moon · 1.62', '1.62'], ['Mars · 3.71', '3.71'], ['Jupiter · 24.79', '24.79']], '9.8', v => { st.g = parseFloat(v); }));
    } else {
      ctl.appendChild(sliderRow('Gravity — None to Lots', 0, 100, 1, st.qual, '', v => { st.qual = v; st.g = 0.2 + (v / 100) * 24.6; }));
      ctl.appendChild(selectRow('Gravity — planet', [['Earth', 'earth'], ['Moon', 'moon'], ['Mars', 'mars'], ['Jupiter', 'jupiter']], 'earth', v => { st.g = { earth: 9.8, moon: 1.62, mars: 3.71, jupiter: 24.79 }[v]; }));
      ctl.appendChild(el('p', 'note', 'Gravity now: ' + fmt(st.g, 1) + ' m/s² — the Lab screen gives you the exact number.'));
    }
    ctl.appendChild(sliderRow('Friction — None to Lots', 0, 1, 0.05, st.fric, '', v => { st.fric = v; }));
    ctl.appendChild(radioRow('Pendulums', [['1 pendulum', '1'], ['2 pendulums', '2']], String(st.nPend), v => { st.nPend = parseInt(v, 10); }));
    if (st.nPend === 2) {
      ctl.appendChild(sliderRow('Length 2', 0.1, 1, 0.01, st.L2, 'm', v => { st.L2 = v; }));
      ctl.appendChild(sliderRow('Mass 2', 0.1, 1.5, 0.05, st.mass2, 'kg', v => { st.mass2 = v; }));
    }
    if (m === 'energy') ctl.appendChild(checkRow('Show Energy Graph', st.energyOpen, v => { st.energyOpen = v; }));
    if (m === 'lab') {
      ctl.appendChild(checkRow('Velocity arrow (green)', st.showVel, v => { st.showVel = v; }));
      ctl.appendChild(checkRow('Acceleration arrow (yellow)', st.showAcc, v => { st.showAcc = v; }));
      ctl.appendChild(el('p', 'note', 'Period Timer: the trace on the right records angle over time — count the swings yourself, or read the period above.'));
    }
    ctl.appendChild(el('p', 'note', 'Toolbox: Ruler and Stopwatch live in the bar above the canvas. Drag the blue bob sideways and let go.'));
  }
  function applyMode(k) {
    st.mode = k; st.playing = false; st.t = 0; st.trace = []; st.heat = 0; setPaused(true);
    document.getElementById('btn-play').textContent = '▶ Swing';
    if (k === 'intro') { st.L = 0.7; st.mass = 1.0; st.qual = 39; st.g = 9.8; st.fric = 0; }
    if (k === 'energy') { st.L = 0.7; st.mass = 1.0; st.g = 9.8; }
    if (k === 'lab') { st.g = 9.81; }
    buildControls();
    setTip(k === 'lab' ? 'Lab: gravity is a real number now — 9.81 m/s², slider 0–25. The Period Timer is on the right.' : sim.tip);
    draw();
  }
  document.getElementById('btn-play').onclick = () => { st.playing = !st.playing; setPaused(!st.playing); document.getElementById('btn-play').textContent = st.playing ? '⏸ Pause' : '▶ Swing'; };
  document.getElementById('btn-reset').onclick = () => { applyMode(st.mode); st.th = 0.6; st.w = 0; st.th2 = -0.5; st.w2 = 0; document.getElementById('winbox').classList.remove('show'); };
  document.getElementById('btn-challenge').onclick = () => { setTip('Challenge: period 2.0 s. Hint: T = 2π√(L/g). With g = 9.8, what L gives T = 2? Try L ≈ 1.0 m — then fine-tune.'); };
  canvas().onpointerdown = e => {
    const r = canvas().getBoundingClientRect(), x = (e.clientX - r.left) * 720 / r.width, y = (e.clientY - r.top) * 420 / r.height;
    const b1 = bobPos(st.L, st.th), b2 = st.nPend === 2 ? bobPos(st.L2, st.th2) : null;
    const pick = Math.hypot(x - b1.x, y - b1.y) < 40 ? 1 : (b2 && Math.hypot(x - b2.x, y - b2.y) < 40 ? 2 : 0);
    if (!pick) return;
    st.playing = false; setPaused(true);
    const move = ev => {
      const mx = (ev.clientX - r.left) * 720 / r.width, my = (ev.clientY - r.top) * 420 / r.height;
      const th = Math.max(-1.1, Math.min(1.1, Math.atan2(mx - px, my - py)));
      if (pick === 1) { st.th = th; st.w = 0; } else { st.th2 = th; st.w2 = 0; }
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); st.playing = true; setPaused(false); document.getElementById('btn-play').textContent = '⏸ Pause'; };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };
  setTheory('<details open><summary>Theory — in one breath</summary><p>Period <code>T = 2π√(L/g)</code> — it does not depend on the mass, or (for small angles) on how far you pull it. Energy swaps: at the top it is all potential, at the bottom all kinetic. Friction turns some of it into heat.</p></details><details><summary>Check it yourself</summary><p>L = 1.00 m, g = 9.8 → T = 2.01 s. L = 0.70 m → T = 1.68 s. L = 0.25 m → T = 1.00 s.</p></details>');
  modeTiles(sim, mode => { applyMode(mode); loop(); });
  applyMode('intro');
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
/* ---------- GODOT 3D PROJECTILE LAB ---------- */
/* ---------- ENERGY SKATE PARK — PhET screens: Intro / Measure / Graphs / Playground ----------
   Rebuilt to the PhET study (2026-11-30). Original Arjuna code/art/text.
   U-track, skater who attaches, leans and slides; Pie Chart / Speed / Path;
   Stick to Track; track shapes; Friction; Gravity; Mass 60 kg (5–100);
   8 skaters (6 people + a cat + a dog); stopwatch + tape measure;
   Grid / Reference Height; "Restart Skater" greyed until placed.
   Measure: V-track with 3 red control-point handles + purple Energy panel
   + probe. Graphs: Energy vs Position with legend toggles. Playground:
   starts empty — "Add Track" builds your own park.
   Physics: the track is a polyline; the skater is a point ON it, tracked by
   arc length s with tangential speed v. a = g·ty − μ·g·|tx|·sign(v) (ty is
   the downward component of the unit tangent). KE = ½mv², PE = mgh from the
   reference height; friction turns energy into heat. Energy is conserved
   when friction is 0 — the skater climbs back to its starting height. */
function buildSkatePark(sim) {
  const SKATERS = [
    { name: 'Arjun', shirt: '#3949ab', skin: '#c68642', hat: 'orange' },
    { name: 'Priya', shirt: '#7e57c2', skin: '#8d5524', hat: 'purple' },
    { name: 'Kabir', shirt: '#ef6c00', skin: '#c68642', hat: 'helmet' },
    { name: 'Meera', shirt: '#f9a825', skin: '#a0662a', hat: 'none' },
    { name: 'Ravi', shirt: '#00897b', skin: '#8d5524', hat: 'cap' },
    { name: 'Anaya', shirt: '#ec407a', skin: '#c68642', hat: 'none' },
    { name: 'Milo the cat', shirt: '#ffcc80', skin: '#ffcc80', hat: 'cat' },
    { name: 'Bruno the dog', shirt: '#a1887f', skin: '#a1887f', hat: 'dog' }
  ];
  const st = { shape: 'parabola', mode: 'intro', mass: 60, g: 9.8, fric: 0,
    showPie: false, showSpeed: false, showPath: false, stick: true,
    skater: 0, placed: false, s: 0, v: 0, path: [], th: 0,
    probe: null, tracks: [], graphTrace: [], t: 0, playing: false,
    vPts: [{ x: 120, y: 140 }, { x: 360, y: 320 }, { x: 600, y: 140 }] };
  const W = 720, H = 420, groundY = 360, PX2M = 20; // 20 px = 1 m
  function trackPoints(shape) {
    const pts = [];
    if (shape === 'parabola') { for (let x = 120; x <= 600; x += 12) pts.push({ x, y: 320 - 0.0022 * (x - 360) * (x - 360) }); }
    else if (shape === 'ramp') { for (let x = 120; x <= 600; x += 12) pts.push({ x, y: 330 - 0.42 * (x - 120) }); }
    else if (shape === 'doublewell') { for (let x = 120; x <= 600; x += 12) pts.push({ x, y: 320 - 0.008 * Math.pow(Math.abs(x - 360) - 120, 2) }); }
    else if (shape === 'loop') {
      // entry ramp down, then a 270° loop (bottom-left -> over the top ->
      // bottom-right), then exit ramp down: the skater really goes round
      for (let x = 120; x <= 350; x += 12) pts.push({ x, y: 330 - 0.2 * (x - 120) });
      for (let a = Math.PI * 0.75; a <= Math.PI * 2.25; a += 0.18) pts.push({ x: 420 + Math.cos(a) * 70, y: 220 + Math.sin(a) * 70 });
      for (let x = 490; x <= 600; x += 12) pts.push({ x, y: 285 + 0.2 * (x - 490) });
    }
    else if (shape === 'v') pts.push.apply(pts, st.vPts);
    return pts;
  }
  function arcLengths(pts) {
    const L = [0];
    for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    return L;
  }
  function pointAt(pts, s) {
    const L = arcLengths(pts), total = L[L.length - 1];
    s = Math.max(0, Math.min(total, s));
    let i = 1; while (i < L.length - 1 && L[i] < s) i++;
    const f = (s - L[i - 1]) / (L[i] - L[i - 1] || 1);
    const x = pts[i - 1].x + f * (pts[i].x - pts[i - 1].x);
    const y = pts[i - 1].y + f * (pts[i].y - pts[i - 1].y);
    const dx = pts[i].x - pts[i - 1].x, dy = pts[i].y - pts[i - 1].y, m = Math.hypot(dx, dy) || 1;
    return { x, y, tx: dx / m, ty: dy / m, total };
  }
  function curTrack() { return trackPoints(st.mode === 'playground' ? (st.tracks[0] || 'none') : (st.shape === 'v' ? 'v' : st.shape)); }
  function energy() {
    const pts = curTrack();
    if (!pts.length || !st.placed) return { ke: 0, pe: 0, th: st.th, total: st.th, h: 0, x: 0 };
    const p = pointAt(pts, st.s);
    const h = Math.max(0, (groundY - p.y) / PX2M);
    const ke = 0.5 * st.mass * (st.v / PX2M) * (st.v / PX2M) * 400, pe = st.mass * st.g * h;
    return { ke, pe, th: st.th, total: ke + pe + st.th, h, x: p.x };
  }
  function placeSkaterAt(x, y) {
    const pts = curTrack(); if (!pts.length) return;
    // snap to the nearest point on the track
    let best = 0, bd = 1e9;
    const L = arcLengths(pts);
    for (let i = 0; i < pts.length; i++) { const d = Math.hypot(pts[i].x - x, pts[i].y - y); if (d < bd) { bd = d; best = L[i]; } }
    st.s = best; st.v = 0; st.placed = true; st.path = []; st.graphTrace = []; st.th = 0; st.t = 0;
    st.playing = true; setPaused(false);
    document.getElementById('btn-play').textContent = '⏸ Pause';
  }
  function step() {
    if (!st.playing || !st.placed) return;
    const dt = (slowMode ? 0.5 : 1) / 60;
    const pts = curTrack(); if (!pts.length) return;
    const p = pointAt(pts, st.s);
    const a = st.g * p.ty * PX2M * 0.05 - st.fric * st.g * Math.abs(p.tx) * PX2M * 0.05 * (Math.abs(st.v) > 2 ? Math.sign(st.v) : 0);
    const v0 = st.v, e0 = 0.5 * st.mass * (v0 / PX2M) * (v0 / PX2M) * 400 + st.mass * st.g * Math.max(0, (groundY - p.y) / PX2M);
    st.v += a * dt; st.s += st.v * dt; st.t += dt;
    const p2 = pointAt(pts, st.s);
    const e1 = 0.5 * st.mass * (st.v / PX2M) * (st.v / PX2M) * 400 + st.mass * st.g * Math.max(0, (groundY - p2.y) / PX2M);
    if (e1 < e0) st.th += Math.max(0, e0 - e1);
    if (st.s <= 0) { st.s = 0; st.v = Math.abs(st.v) * 0.4; }
    if (st.s >= p2.total) { st.s = p2.total; st.v = -Math.abs(st.v) * 0.4; }
    if (Math.abs(st.v) < 1 && Math.abs(p2.ty) < 0.02) st.v = 0;
    if (st.showPath) { st.path.push({ x: p2.x, y: p2.y }); if (st.path.length > 400) st.path.shift(); }
    if (st.mode === 'graphs') { const e = energy(); st.graphTrace.push({ x: p2.x, ke: e.ke, pe: e.pe, th: e.th, tot: e.total }); if (st.graphTrace.length > 300) st.graphTrace.shift(); }
  }
  function drawSkater(c, x, y, lean, sk) {
    c.save(); c.translate(x, y); c.rotate(lean * 0.5);
    c.fillStyle = '#795548'; c.fillRect(-16, 2, 32, 5);
    c.fillStyle = '#26221a'; c.beginPath(); c.arc(-10, 9, 3, 0, 7); c.arc(10, 9, 3, 0, 7); c.fill();
    if (sk.hat === 'cat') {
      c.fillStyle = '#ffcc80'; c.beginPath(); c.ellipse(0, -14, 14, 10, 0, 0, 7); c.fill();
      c.beginPath(); c.moveTo(-10, -20); c.lineTo(-6, -30); c.lineTo(-2, -20); c.moveTo(2, -20); c.lineTo(6, -30); c.lineTo(10, -20); c.fill();
      c.fillStyle = '#26221a'; c.font = '10px sans-serif'; c.fillText('=^.^=', -12, -12);
    } else if (sk.hat === 'dog') {
      c.fillStyle = '#a1887f'; c.beginPath(); c.ellipse(0, -14, 15, 10, 0, 0, 7); c.fill();
      c.beginPath(); c.ellipse(-14, -12, 5, 8, 0.4, 0, 7); c.ellipse(14, -12, 5, 8, -0.4, 0, 7); c.fill();
      c.fillStyle = '#26221a'; c.beginPath(); c.arc(6, -12, 2.5, 0, 7); c.fill();
    } else {
      c.strokeStyle = '#37474f'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, -12); c.lineTo(-6, 0); c.moveTo(0, -12); c.lineTo(6, 0); c.stroke();
      c.fillStyle = sk.shirt; c.fillRect(-8, -30, 16, 20);
      c.fillStyle = sk.skin; c.beginPath(); c.arc(0, -38, 8, 0, 7); c.fill();
      if (sk.hat === 'orange' || sk.hat === 'helmet') { c.fillStyle = '#ef6c00'; c.beginPath(); c.arc(0, -40, 9, Math.PI, 0); c.fill(); c.fillRect(-9, -42, 18, 3); }
      else if (sk.hat === 'purple') { c.fillStyle = '#7e57c2'; c.beginPath(); c.arc(0, -40, 9, Math.PI, 0); c.fill(); }
      else if (sk.hat === 'cap') { c.fillStyle = '#00897b'; c.beginPath(); c.arc(0, -40, 8, Math.PI, 0); c.fill(); c.fillRect(0, -42, 12, 3); }
    }
    c.restore();
  }
  function draw() {
    const c = ctxOf();
    c.fillStyle = '#bfe3ff'; c.fillRect(0, 0, W, H);
    drawClouds(c, nowSec(), W);
    c.fillStyle = '#8d9e7a'; c.beginPath(); c.moveTo(0, 300); c.lineTo(140, 220); c.lineTo(300, 300); c.fill();
    c.fillStyle = '#a1887f'; c.fillRect(0, groundY, W, H - groundY);
    const pts = curTrack();
    if (st.mode === 'playground' && !st.tracks.length) {
      c.fillStyle = '#26221a'; c.font = 'bold 18px Georgia'; c.textAlign = 'center';
      c.fillText('Currently, no track built.', 360, 180);
      c.font = '15px sans-serif'; c.fillText('Add tracks to start building your own skate park.', 360, 210);
      c.textAlign = 'left';
    } else if (pts.length) {
      c.strokeStyle = '#616161'; c.lineWidth = 12; c.beginPath();
      pts.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 2; c.setLineDash([6, 8]); c.beginPath();
      pts.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); c.stroke(); c.setLineDash([]);
      if (st.mode === 'measure') st.vPts.forEach(p => { c.fillStyle = '#d32f2f'; c.beginPath(); c.arc(p.x, p.y, 9, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke(); });
      if (st.mode === 'graphs') { const bp = pts[Math.floor(pts.length / 2)]; c.fillStyle = '#d32f2f'; c.beginPath(); c.arc(bp.x, bp.y, 9, 0, 7); c.fill(); }
    }
    if (st.showPath) { c.fillStyle = 'rgba(194,65,12,.5)'; st.path.forEach(p => { c.beginPath(); c.arc(p.x, p.y, 2.5, 0, 7); c.fill(); }); }
    if (!st.placed) {
      drawSkater(c, 640, groundY - 12, 0, SKATERS[st.skater]);
      c.fillStyle = '#d32f2f'; c.beginPath(); c.arc(640, groundY + 2, 4, 0, 7); c.fill();
      c.fillStyle = '#26221a'; c.font = '13px sans-serif'; c.fillText('Drag ' + SKATERS[st.skater].name + ' onto the track!', 470, groundY - 60);
    } else {
      const p = pointAt(pts, st.s);
      drawSkater(c, p.x, p.y - 12, Math.atan2(p.ty, p.tx), SKATERS[st.skater]);
      if (st.showSpeed) { const e = energy(); c.fillStyle = '#26221a'; c.font = 'bold 14px sans-serif'; c.fillText('Speed ' + fmt(Math.abs(st.v) / PX2M, 1) + ' m/s', 20, 30); c.fillText('Height ' + fmt(e.h, 1) + ' m', 20, 50); }
      if (st.showPie) {
        const e = energy(), tot = Math.max(1, e.total), cx = 640, cy = 70, r = 34;
        let a0 = -Math.PI / 2;
        [['KE', e.ke, '#2e7d32'], ['PE', e.pe, '#3949ab'], ['Thermal', e.th, '#ef6c00']].forEach(seg => {
          const a1 = a0 + (seg[1] / tot) * Math.PI * 2;
          c.fillStyle = seg[2]; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, r, a0, a1); c.fill(); a0 = a1;
        });
        c.fillStyle = '#26221a'; c.font = 'bold 12px sans-serif'; c.fillText('Energy pie', cx - 30, cy + r + 16);
      }
      if (st.mode === 'measure') {
        c.fillStyle = '#ede7f6'; c.strokeStyle = '#7e57c2'; c.lineWidth = 2; c.strokeRect(20, 20, 170, 110);
        const e = energy();
        c.fillStyle = '#26221a'; c.font = 'bold 13px sans-serif'; c.fillText('Energy', 30, 40);
        c.font = '13px sans-serif';
        c.fillText('Kinetic: ' + (st.probe ? fmt(e.ke, 0) + ' J' : '—'), 30, 62);
        c.fillText('Potential: ' + (st.probe ? fmt(e.pe, 0) + ' J' : '—'), 30, 82);
        c.fillText('Thermal: ' + (st.probe ? fmt(e.th, 0) + ' J' : '—'), 30, 102);
        c.fillText('Total: ' + (st.probe ? fmt(e.total, 0) + ' J' : '—'), 30, 122);
        if (st.probe) {
          c.strokeStyle = '#26221a'; c.lineWidth = 2; c.beginPath(); c.moveTo(200, 40); c.lineTo(st.probe.x, st.probe.y); c.stroke();
          c.strokeStyle = '#d32f2f'; c.beginPath(); c.moveTo(st.probe.x - 10, st.probe.y); c.lineTo(st.probe.x + 10, st.probe.y); c.moveTo(st.probe.x, st.probe.y - 10); c.lineTo(st.probe.x, st.probe.y + 10); c.stroke();
        }
      }
      if (st.mode === 'graphs' && st.graphTrace.length > 1) {
        c.fillStyle = '#fff'; c.strokeStyle = '#26221a'; c.strokeRect(20, 240, 300, 130);
        c.fillStyle = '#26221a'; c.font = 'bold 12px sans-serif'; c.fillText('Energy vs Position', 30, 258);
        const mx = Math.max.apply(null, st.graphTrace.map(p => Math.max(p.ke, p.pe, p.th, p.tot, 1)));
        const plot = (key, col) => { c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); st.graphTrace.forEach((p, i) => { const x = 30 + (p.x - 120) / 480 * 280, y = 360 - (p[key] / mx) * 100; i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); };
        plot('ke', '#2e7d32'); plot('pe', '#3949ab'); plot('th', '#ef6c00'); plot('tot', '#7e57c2');
      }
    }
    const e = energy();
    setReadouts([['Kinetic energy', fmt(e.ke, 0), 'J'], ['Potential energy', fmt(e.pe, 0), 'J'], ['Thermal', fmt(e.th, 0), 'J'], ['Total energy', fmt(e.total, 0), 'J'], ['Mass', st.mass, 'kg']]);
  }
  function loop() { step(); draw(); if (current === sim) raf = requestAnimationFrame(loop); }
  stepFn = () => { const was = st.playing; st.playing = true; step(); st.playing = was; draw(); };
  function buildControls() {
    const ctl = document.getElementById('controls'); ctl.innerHTML = '';
    const m = st.mode;
    if (m !== 'playground') {
      ctl.appendChild(checkRow('Pie Chart', st.showPie, v => { st.showPie = v; }));
      ctl.appendChild(checkRow('Speed', st.showSpeed, v => { st.showSpeed = v; }));
      ctl.appendChild(checkRow('Path', st.showPath, v => { st.showPath = v; }));
      ctl.appendChild(checkRow('Stick to Track', st.stick, v => { st.stick = v; }));
      const shapes = el('div', 'ctl'); shapes.innerHTML = '<label><span>Track shape</span></label><div class="radios">' +
        [['Parabola', 'parabola'], ['Ramp', 'ramp'], ['Double Well', 'doublewell'], ['Loop', 'loop']].map(o => '<label class="radio-opt"><input type="radio" name="trk" value="' + o[1] + '"' + (st.shape === o[1] ? ' checked' : '') + '> ' + o[0] + '</label>').join('') + '</div>';
      shapes.querySelectorAll('input').forEach(r => r.addEventListener('change', () => { st.shape = r.value; st.placed = false; st.v = 0; st.playing = false; }));
      ctl.appendChild(shapes);
      ctl.appendChild(sliderRow('Friction — None to Lots', 0, 1, 0.05, st.fric, '', v => { st.fric = v; }));
      ctl.appendChild(sliderRow('Gravity', 1, 26, 0.1, st.g, 'm/s²', v => { st.g = v; }));
      ctl.appendChild(sliderRow('Mass', 5, 100, 1, st.mass, 'kg', v => { st.mass = v; }));
      const sk = el('div', 'ctl'); sk.innerHTML = '<label><span>Skater Selection</span></label><div class="skaters">' +
        SKATERS.map((s, i) => '<button type="button" class="skater-btn' + (st.skater === i ? ' on' : '') + '" data-i="' + i + '">' + s.name + '</button>').join('') + '</div>';
      sk.querySelectorAll('.skater-btn').forEach(b => b.addEventListener('click', () => { st.skater = parseInt(b.dataset.i, 10); buildControls(); }));
      ctl.appendChild(sk);
    } else {
      ctl.appendChild(el('p', 'note', 'Playground starts empty. Add a track, then drag a skater onto it.'));
      const add = el('button', 'ghost-btn', '＋ Add Track'); add.addEventListener('click', () => { st.tracks = ['parabola']; st.shape = 'parabola'; buildControls(); draw(); });
      ctl.appendChild(add);
      const erase = el('button', 'ghost-btn', 'Erase Tracks'); erase.disabled = !st.tracks.length; erase.addEventListener('click', () => { st.tracks = []; st.placed = false; buildControls(); draw(); });
      ctl.appendChild(erase);
      ctl.appendChild(sliderRow('Mass', 5, 100, 1, st.mass, 'kg', v => { st.mass = v; }));
    }
    ctl.appendChild(el('p', 'note', 'Drag the skater onto the track — the red dot under the board snaps on. Restart Skater is greyed until the skater is placed.'));
  }
  document.getElementById('btn-play').onclick = () => { if (!st.placed) { setTip('Drag the skater onto the track first!'); return; } st.playing = !st.playing; setPaused(!st.playing); document.getElementById('btn-play').textContent = st.playing ? '⏸ Pause' : '▶ Play'; };
  document.getElementById('btn-reset').onclick = () => { st.placed = false; st.v = 0; st.playing = false; st.path = []; st.graphTrace = []; st.th = 0; setPaused(true); document.getElementById('btn-play').textContent = '▶ Play'; document.getElementById('winbox').classList.remove('show'); buildControls(); };
  document.getElementById('btn-challenge').onclick = () => { setTip('Challenge: with friction at 0, the skater should come back up to (almost) the same height it started from. Try it — that is energy conservation.'); };
  canvas().onpointerdown = e => {
    const r = canvas().getBoundingClientRect(), x = (e.clientX - r.left) * 720 / r.width, y = (e.clientY - r.top) * 420 / r.height;
    if (st.mode === 'measure') {
      const hit = st.vPts.findIndex(p => Math.hypot(x - p.x, y - p.y) < 16);
      if (hit >= 0) {
        const move = ev => { const mx = (ev.clientX - r.left) * 720 / r.width, my = (ev.clientY - r.top) * 420 / r.height; st.vPts[hit] = { x: Math.max(60, Math.min(660, mx)), y: Math.max(80, Math.min(340, my)) }; };
        const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
        addEventListener('pointermove', move); addEventListener('pointerup', up); return;
      }
      st.probe = { x, y }; return;
    }
    if (!st.placed && Math.hypot(x - 640, y - (groundY - 12)) < 50) {
      const up = ev => {
        removeEventListener('pointerup', up);
        const mx = (ev.clientX - r.left) * 720 / r.width, my = (ev.clientY - r.top) * 420 / r.height;
        if (my < groundY - 20) placeSkaterAt(mx, my);
      };
      addEventListener('pointerup', up);
    }
  };
  setTheory('<details open><summary>Theory — in one breath</summary><p>Energy is conserved: <code>KE + PE = ½mv² + mgh</code> stays the same while the skater slides (friction turns some of it into heat). That is why the skater climbs back to (almost) the height it started from.</p></details><details><summary>Check it yourself</summary><p>Mass 60 kg, height 6 m: PE = 60 × 9.8 × 6 = 3528 J. At the bottom that is all kinetic: v = √(2 × 3528 / 60) = 10.8 m/s.</p></details>');
  modeTiles(sim, mode => { st.mode = mode; if (mode === 'measure') st.shape = 'v'; if (mode === 'playground') { st.tracks = []; st.placed = false; } buildControls(); loop(); });
  buildControls(); draw();
}

/* ---------- BALANCING CHEMICAL EQUATIONS — PhET screens: Intro / Equations / Game ----------
   Rebuilt to the PhET study (2026-11-30). Original Arjuna code/art/text.
   Reactants / Products white boxes, spinner coefficients, jiggling molecule
   clusters; "Make Ammonia" / "Separate Water" / "Combust Methane".
   Game: levels 1–3, 5 stars, 5 challenges, Check, Timer Off, Score. */
function buildBalancing(sim) {
  const ATOMS = { H: '#ffffff', O: '#d32f2f', N: '#3949ab', C: '#26221a', Fe: '#b45309', Cl: '#2e7d32', Na: '#7e57c2', S: '#f9a825' };
  const RXNS = [
    { name: 'Make Ammonia', r: [['N₂', { N: 2 }, 1], ['H₂', { H: 2 }, 1]], p: [['NH₃', { N: 1, H: 3 }, 1]], ans: [1, 3, 2] },
    { name: 'Separate Water', r: [['H₂O', { H: 2, O: 1 }, 1]], p: [['H₂', { H: 2 }, 1], ['O₂', { O: 2 }, 1]], ans: [2, 2, 1] },
    { name: 'Combust Methane', r: [['CH₄', { C: 1, H: 4 }, 1], ['O₂', { O: 2 }, 1]], p: [['CO₂', { C: 1, O: 2 }, 1], ['H₂O', { H: 2, O: 1 }, 1]], ans: [1, 2, 1, 2] },
    { name: 'Burn Hydrogen', r: [['H₂', { H: 2 }, 1], ['O₂', { O: 2 }, 1]], p: [['H₂O', { H: 2, O: 1 }, 1]], ans: [2, 1, 2] },
    { name: 'Rust Iron', r: [['Fe', { Fe: 1 }, 1], ['O₂', { O: 2 }, 1]], p: [['Fe₂O₃', { Fe: 2, O: 3 }, 1]], ans: [4, 3, 2] },
    { name: 'Make Salt', r: [['Na', { Na: 1 }, 1], ['Cl₂', { Cl: 2 }, 1]], p: [['NaCl', { Na: 1, Cl: 1 }, 1]], ans: [2, 1, 2] }
  ];
  const st = { rxn: 0, coeffs: [], mode: 'intro', level: 0, challenge: 0, score: 0, stars: [0, 0, 0], timerOff: true, gameOn: false, order: [] };
  function cur() { return RXNS[st.rxn]; }
  function resetCoeffs() { const r = cur(); st.coeffs = r.r.concat(r.p).map(s => s[2]); }
  function counts(side) {
    const r = cur(), c = {};
    const list = side === 'r' ? r.r : r.p;
    const off = side === 'r' ? 0 : r.r.length;
    list.forEach((s, i) => { const n = st.coeffs[off + i]; Object.keys(s[1]).forEach(a => { c[a] = (c[a] || 0) + s[1][a] * n; }); });
    return c;
  }
  function balanced() { const a = counts('r'), b = counts('p'); const keys = new Set(Object.keys(a).concat(Object.keys(b))); let ok = true; keys.forEach(k => { if ((a[k] || 0) !== (b[k] || 0)) ok = false; }); return ok; }
  function drawMolecule(c, x, y, atoms, t) {
    const keys = Object.keys(atoms), n = keys.reduce((s, k) => s + atoms[k], 0);
    const jig = Math.sin(t * 2 + x) * 1.5;
    let i = 0;
    keys.forEach(k => { for (let j = 0; j < atoms[k]; j++) { const ox = (i - (n - 1) / 2) * 16, oy = (i % 2 ? 8 : -8) + jig; c.fillStyle = ATOMS[k] || '#888'; c.beginPath(); c.arc(x + ox, y + oy, 10, 0, 7); c.fill(); c.strokeStyle = '#26221a'; c.lineWidth = 1.5; c.stroke(); c.fillStyle = '#26221a'; c.font = 'bold 9px sans-serif'; c.textAlign = 'center'; c.fillText(k, x + ox, y + oy + 3); c.textAlign = 'left'; i++; } });
  }
  function draw() {
    const c = ctxOf(), t = nowSec();
    c.fillStyle = '#e3f2fd'; c.fillRect(0, 0, 720, 420);
    const r = cur();
    // two white boxes: Reactants | Products, big blue arrow between
    c.fillStyle = '#fff'; c.strokeStyle = '#26221a'; c.lineWidth = 2;
    c.strokeRect(30, 60, 280, 240); c.strokeRect(410, 60, 280, 240);
    c.fillStyle = '#26221a'; c.font = 'bold 16px Georgia'; c.fillText('Reactants', 40, 84); c.fillText('Products', 420, 84);
    c.fillStyle = '#1565c0'; c.beginPath(); c.moveTo(330, 170); c.lineTo(390, 170); c.lineTo(390, 150); c.lineTo(420, 180); c.lineTo(390, 210); c.lineTo(390, 190); c.lineTo(330, 190); c.fill();
    // molecule clusters, jiggling gently
    const drawSide = (list, off, x0, w) => {
      list.forEach((s, i) => {
        const n = st.coeffs[off + i];
        const show = Math.min(n, 4);
        for (let k = 0; k < show; k++) drawMolecule(c, x0 + 60 + (k % 2) * 110, 150 + Math.floor(k / 2) * 60, s[1], t + i);
        c.fillStyle = '#26221a'; c.font = 'bold 15px sans-serif';
        c.fillText(n + ' × ' + s[0] + (n > 4 ? '  (showing 4)' : ''), x0 + 20, 105 + i * 0);
      });
    };
    drawSide(r.r, 0, 30, 280); drawSide(r.p, r.r.length, 410, 280);
    // atom counts
    const a = counts('r'), b = counts('p');
    c.font = '13px sans-serif'; c.fillStyle = '#26221a';
    c.fillText('Atoms in: ' + Object.keys(a).map(k => k + ' ' + a[k]).join(', '), 40, 330);
    c.fillText('Atoms out: ' + Object.keys(b).map(k => k + ' ' + b[k]).join(', '), 420, 330);
    if (st.gameOn) {
      c.fillStyle = '#1565c0'; c.fillRect(0, 0, 720, 34);
      c.fillStyle = '#fff'; c.font = 'bold 14px sans-serif';
      c.fillText('Level: ' + (st.level + 1) + '  |  Challenge ' + (st.challenge + 1) + ' of 5  |  Score: ' + st.score, 16, 22);
      c.fillText('★'.repeat(st.stars[st.level]) + '☆'.repeat(5 - st.stars[st.level]), 560, 22);
    }
    if (balanced()) {
      c.fillStyle = '#2e7d32'; c.font = 'bold 20px Georgia'; c.textAlign = 'center';
      c.fillText('✓ Balanced! Every atom is accounted for.', 360, 380); c.textAlign = 'left';
    }
    setReadouts([['Reaction', r.name, ''], ['Balanced', balanced() ? 'Yes ✓' : 'Not yet', ''], ['Score', st.score, 'pts']]);
  }
  function loop() { draw(); if (current === sim) raf = requestAnimationFrame(loop); }
  function checkWin() {
    if (!balanced()) { setTip('Not balanced yet — count the atoms on each side. Which element is short?', 'think'); return; }
    if (st.gameOn) {
      st.score += 100; st.stars[st.level] = Math.max(st.stars[st.level], st.challenge + 1);
      if (st.challenge < 4) { st.challenge++; st.rxn = st.order[st.challenge]; resetCoeffs(); buildControls(); setTip('Correct! +100 points. Challenge ' + (st.challenge + 1) + ' of 5.'); }
      else { st.gameOn = false; win(sim, 'Level ' + (st.level + 1) + ' complete! Score ' + st.score + ' — ' + st.stars[st.level] + ' stars.'); buildControls(); }
    } else {
      win(sim, cur().name + ' is balanced! ' + cur().ans.join(' : ') + ' — atoms in = atoms out.');
    }
  }
  function buildControls() {
    const ctl = document.getElementById('controls'); ctl.innerHTML = '';
    const r = cur();
    if (st.mode === 'game' && !st.gameOn) {
      ctl.appendChild(el('h3', '', 'Choose Your Level'));
      [0, 1, 2].forEach(lv => {
        const card = el('div', 'level-card');
        card.innerHTML = '<b>Level ' + (lv + 1) + '</b><div class="stars">' + '★'.repeat(st.stars[lv]) + '☆'.repeat(5 - st.stars[lv]) + '</div><p>' + st.stars[lv] + ' Stars</p>';
        card.addEventListener('click', () => { st.level = lv; st.challenge = 0; st.score = 0; st.gameOn = true; st.order = [0, 1, 2, 3, 4].map(i => (i + lv) % RXNS.length); st.rxn = st.order[0]; resetCoeffs(); buildControls(); });
        ctl.appendChild(card);
      });
      ctl.appendChild(checkRow('Timer Off', st.timerOff, v => { st.timerOff = v; }));
      ctl.appendChild(el('p', 'note', 'Five challenges per level. Balance each equation to earn a star.'));
      return;
    }
    r.r.concat(r.p).forEach((s, i) => {
      const sp = spinnerRow(s[0] + ' coefficient', st.coeffs[i], 0, 9, v => { st.coeffs[i] = v; });
      ctl.appendChild(sp);
    });
    const chk = el('button', 'big-play', '✓ Check'); chk.style.marginTop = '10px';
    chk.addEventListener('click', checkWin);
    ctl.appendChild(chk);
    if (st.gameOn) {
      const so = el('button', 'ghost-btn', 'Start Over'); so.addEventListener('click', () => { st.gameOn = false; st.challenge = 0; buildControls(); });
      ctl.appendChild(so);
    }
    const pick = el('div', 'ctl'); pick.innerHTML = '<label><span>Reaction</span></label><div class="radios">' +
      RXNS.slice(0, 3).map((x, i) => '<label class="radio-opt"><input type="radio" name="rxn" value="' + i + '"' + (st.rxn === i ? ' checked' : '') + '> ' + x.name + '</label>').join('') + '</div>';
    pick.querySelectorAll('input').forEach(inp => inp.addEventListener('change', () => { st.rxn = parseInt(inp.value, 10); resetCoeffs(); buildControls(); }));
    ctl.appendChild(pick);
  }
  document.getElementById('btn-play').onclick = () => { setTip('No play button here — just spin the coefficients until both sides match.'); };
  document.getElementById('btn-reset').onclick = () => { resetCoeffs(); st.gameOn = false; document.getElementById('winbox').classList.remove('show'); buildControls(); };
  document.getElementById('btn-challenge').onclick = () => { setTip('Challenge: balance ' + cur().name + ' — the answer is ' + cur().ans.join(' : ') + '. Can you find it without peeking?'); };
  setTheory('<details open><summary>Theory — in one breath</summary><p>Atoms are never created or destroyed in a reaction — so the number of each atom must be the same on both sides. Coefficients multiply whole molecules; you cannot change the little subscripts.</p></details><details><summary>Answers</summary><p>Make Ammonia 1 : 3 : 2 · Separate Water 2 : 2 : 1 · Combust Methane 1 : 2 : 1 : 2 · Burn Hydrogen 2 : 1 : 2 · Rust Iron 4 : 3 : 2 · Make Salt 2 : 1 : 2.</p></details>');
  resetCoeffs();
  modeTiles(sim, mode => { st.mode = mode; if (mode === 'game') st.gameOn = false; buildControls(); loop(); });
  buildControls(); draw();
}

/* ---------- GRAPHING LINES — PhET screens: Slope / Slope-Intercept / Point-Slope / Line Game ----------
   Rebuilt to the PhET study (2026-11-30). Original Arjuna code/art/text.
   Pale-yellow grid −10 to 10, draggable points SNAPPING to integers,
   rise/run arrows, formula updating live with the line, Save Line /
   Erase Lines, y = mx + b spinners, reference lines y = x / y = −x. */
function buildGraphingLines(sim) {
  const st = { mode: 'slope', p1: { x: 1, y: 2 }, p2: { x: 3, y: 4 }, m: 2 / 3, b: 1,
    showSlope: true, showGrid: true, showYx: false, showYnx: false,
    saved: [], target: { p1: { x: -2, y: -1 }, p2: { x: 4, y: 5 } }, gameScore: 0, won: false };
  const W = 720, H = 420, OX = 360, OY = 210, S = 18; // 18 px = 1 unit
  const toPx = p => ({ x: OX + p.x * S, y: OY - p.y * S });
  const toGrid = (x, y) => ({ x: Math.max(-10, Math.min(10, Math.round((x - OX) / S))), y: Math.max(-10, Math.min(10, Math.round((OY - y) / S))) });
  const slope = () => (st.p2.x - st.p1.x) === 0 ? null : (st.p2.y - st.p1.y) / (st.p2.x - st.p1.x);
  function drawLine(c, p1, p2, col, dashed) {
    const a = toPx(p1), b = toPx(p2);
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
    c.strokeStyle = col; c.lineWidth = 3; if (dashed) c.setLineDash([6, 6]);
    c.beginPath(); c.moveTo(a.x - ux * 400, a.y - uy * 400); c.lineTo(b.x + ux * 400, b.y + uy * 400); c.stroke(); c.setLineDash([]);
    c.fillStyle = col;
    [[b.x + ux * 400, b.y + uy * 400, Math.atan2(uy, ux)], [a.x - ux * 400, a.y - uy * 400, Math.atan2(-uy, -ux)]].forEach(t => {
      c.beginPath(); c.moveTo(t[0] + Math.cos(t[2]) * 12, t[1] + Math.sin(t[2]) * 12);
      c.lineTo(t[0] + Math.cos(t[2] + 2.6) * 12, t[1] + Math.sin(t[2] + 2.6) * 12);
      c.lineTo(t[0] + Math.cos(t[2] - 2.6) * 12, t[1] + Math.sin(t[2] - 2.6) * 12); c.fill();
    });
  }
  function draw() {
    const c = ctxOf();
    c.fillStyle = '#fff8e1'; c.fillRect(0, 0, W, H);
    if (st.showGrid) {
      c.strokeStyle = '#e8dcc0'; c.lineWidth = 1;
      for (let i = -10; i <= 10; i++) { c.beginPath(); c.moveTo(OX + i * S, 10); c.lineTo(OX + i * S, 410); c.stroke(); c.beginPath(); c.moveTo(160, OY + i * S); c.lineTo(560, OY + i * S); c.stroke(); }
    }
    c.strokeStyle = '#26221a'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(OX, 10); c.lineTo(OX, 410); c.moveTo(160, OY); c.lineTo(560, OY); c.stroke();
    c.fillStyle = '#26221a'; c.font = '11px sans-serif';
    for (let i = -10; i <= 10; i += 2) { c.fillText(String(i), OX + i * S - 3, OY + 14); if (i !== 0) c.fillText(String(i), OX + 6, OY - i * S + 4); }
    if (st.showYx) drawLine(c, { x: -10, y: -10 }, { x: 10, y: 10 }, '#9e9e9e', true);
    if (st.showYnx) drawLine(c, { x: -10, y: 10 }, { x: 10, y: -10 }, '#9e9e9e', true);
    st.saved.forEach(l => drawLine(c, l.p1, l.p2, '#90a4ae', true));
    if (st.mode === 'game') drawLine(c, st.target.p1, st.target.p2, '#d32f2f', true);
    const m = slope();
    if (m !== null) drawLine(c, st.p1, st.p2, '#26221a', false);
    // rise / run arrows
    if (st.showSlope && m !== null) {
      const a = toPx(st.p1), b = toPx(st.p2);
      c.strokeStyle = '#1565c0'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(b.x, a.y); c.lineTo(b.x, b.y); c.stroke();
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, a.y); c.stroke();
      c.fillStyle = '#1565c0'; c.font = 'bold 13px sans-serif';
      c.fillText('rise ' + (st.p2.y - st.p1.y), b.x + 6, (a.y + b.y) / 2);
      c.fillText('run ' + (st.p2.x - st.p1.x), (a.x + b.x) / 2 - 10, a.y - 8);
    }
    // draggable points (snap to integers)
    const pt = (p, col, label) => {
      const q = toPx(p);
      c.fillStyle = col; c.beginPath(); c.arc(q.x, q.y, 9, 0, 7); c.fill(); c.strokeStyle = '#26221a'; c.lineWidth = 2; c.stroke();
      c.fillStyle = '#26221a'; c.font = 'bold 12px sans-serif'; c.fillText(label + ' (' + p.x + ', ' + p.y + ')', q.x + 12, q.y - 10);
    };
    pt(st.p1, '#7e57c2', 'P1'); pt(st.p2, '#c0ca33', 'P2');
    c.fillStyle = '#26221a'; c.font = 'bold 15px Georgia';
    if (m === null) c.fillText('vertical line — slope is undefined', 30, 30);
    else if (st.mode === 'slope-intercept') c.fillText('y = ' + fmt(m, 2) + 'x + ' + fmt(st.b, 2), 30, 30);
    else c.fillText('slope is ' + (Number.isInteger(m) ? m : m.toFixed(2)), 30, 30);
    const bInt = st.p1.y - (m === null ? 0 : m * st.p1.x);
    setReadouts([
      ['Slope m', m === null ? 'undefined' : fmt(m, 2), ''],
      ['Formula', m === null ? 'x = ' + st.p1.x : 'm = (' + st.p2.y + '−' + st.p1.y + ')/(' + st.p2.x + '−' + st.p1.x + ') = ' + fmt(m, 2), ''],
      ['y-intercept', m === null ? '—' : fmt(bInt, 2), ''],
      ['Score', st.gameScore, 'pts']
    ]);
  }
  function loop() { draw(); if (current === sim) raf = requestAnimationFrame(loop); }
  function applySlopeIntercept() {
    // y = m x + b spinners: rebuild the two points from m and b
    st.p1 = { x: 0, y: Math.max(-10, Math.min(10, Math.round(st.b))) };
    st.p2 = { x: 3, y: Math.max(-10, Math.min(10, Math.round(st.m * 3 + st.b))) };
  }
  function buildControls() {
    const ctl = document.getElementById('controls'); ctl.innerHTML = '';
    const m = st.mode;
    if (m === 'slope-intercept' || m === 'point-slope') {
      ctl.appendChild(el('p', 'note', m === 'slope-intercept' ? 'Equation: y = mx + b — spin m and b, the line follows.' : 'Equation: y − y₁ = m(x − x₁) — spin m, the line pivots on P1.'));
      const ms = spinnerRow('Slope m (×⅓ steps)', Math.round(st.m * 3), -30, 30, v => { st.m = v / 3; applySlopeIntercept(); });
      ctl.appendChild(ms);
      if (m === 'slope-intercept') {
        const bs = spinnerRow('Intercept b', Math.round(st.b), -10, 10, v => { st.b = v; applySlopeIntercept(); });
        ctl.appendChild(bs);
      }
    }
    ctl.appendChild(checkRow('Slope (rise/run arrows)', st.showSlope, v => { st.showSlope = v; }));
    ctl.appendChild(checkRow('Grid', st.showGrid, v => { st.showGrid = v; }));
    ctl.appendChild(checkRow('Reference line y = x', st.showYx, v => { st.showYx = v; }));
    ctl.appendChild(checkRow('Reference line y = −x', st.showYnx, v => { st.showYnx = v; }));
    const sv = el('button', 'ghost-btn', '💾 Save Line'); sv.addEventListener('click', () => { st.saved.push({ p1: { ...st.p1 }, p2: { ...st.p2 } }); setTip('Line saved — it stays faintly on the grid. Erase Lines clears all saved lines.'); });
    ctl.appendChild(sv);
    const er = el('button', 'ghost-btn', '🧽 Erase Lines'); er.disabled = !st.saved.length; er.addEventListener('click', () => { st.saved = []; buildControls(); });
    ctl.appendChild(er);
    if (m === 'game') {
      const chk = el('button', 'big-play', '✓ Check my line'); chk.style.marginTop = '10px';
      chk.addEventListener('click', () => {
        const m1 = slope(), m2 = (st.target.p2.y - st.target.p1.y) / (st.target.p2.x - st.target.p1.x);
        const b1 = st.p1.y - m1 * st.p1.x, b2 = st.target.p1.y - m2 * st.target.p1.x;
        if (Math.abs(m1 - m2) < 0.01 && Math.abs(b1 - b2) < 0.1) { st.gameScore += 100; win(sim, 'Your line matches the red target line! +100 points.'); st.target = { p1: { x: -3, y: 2 }, p2: { x: 3, y: -4 } }; }
        else setTip('Not quite — compare the slopes: yours ' + fmt(m1, 2) + ', target ' + fmt(m2, 2) + '. Move P1 or P2.', 'think');
      });
      ctl.appendChild(chk);
      ctl.appendChild(el('p', 'note', 'Line Game: drag P1 and P2 until your black line lies exactly on the red dashed target line.'));
    }
    ctl.appendChild(el('p', 'note', 'Drag the points — they SNAP to whole numbers on the grid. Everything (line, arrows, formula) updates instantly.'));
  }
  document.getElementById('btn-play').onclick = () => { setTip('No play button here — just drag the points.'); };
  document.getElementById('btn-reset').onclick = () => { st.p1 = { x: 1, y: 2 }; st.p2 = { x: 3, y: 4 }; st.saved = []; st.m = 2 / 3; st.b = 1; document.getElementById('winbox').classList.remove('show'); buildControls(); };
  document.getElementById('btn-challenge').onclick = () => { setTip('Challenge: make a line with slope exactly 2 — pick two points with rise 2 for every run 1.'); };
  canvas().onpointerdown = e => {
    const r = canvas().getBoundingClientRect(), x = (e.clientX - r.left) * 720 / r.width, y = (e.clientY - r.top) * 420 / r.height;
    const a = toPx(st.p1), b = toPx(st.p2);
    const pick = Math.hypot(x - a.x, y - a.y) < 24 ? 'p1' : (Math.hypot(x - b.x, y - b.y) < 24 ? 'p2' : null);
    if (!pick) return;
    const move = ev => {
      const mx = (ev.clientX - r.left) * 720 / r.width, my = (ev.clientY - r.top) * 420 / r.height;
      st[pick] = toGrid(mx, my);
      if (st.mode === 'slope-intercept' || st.mode === 'point-slope') { const mm = slope(); if (mm !== null) st.m = Math.round(mm * 3) / 3; }
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      if (st.mode === 'slope-intercept') { const mm = slope(); if (mm !== null) { st.m = Math.round(mm * 3) / 3; st.b = Math.round((st.p1.y - st.m * st.p1.x) * 10) / 10; } }
      buildControls(); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };
  setTheory('<details open><summary>Theory — in one breath</summary><p>Slope <code>m = (y₂−y₁)/(x₂−x₁) = rise/run</code> — how steep the line is. In <code>y = mx + b</code>, <code>m</code> is the slope and <code>b</code> is where the line crosses the y-axis.</p></details><details><summary>Check it yourself</summary><p>Points (1, 2) and (3, 4): m = (4−2)/(3−1) = 2/2 = 1. Drag P2 to (5, 7): m = (7−2)/(5−1) = 5/4.</p></details>');
  modeTiles(sim, mode => { st.mode = mode; if (mode === 'slope-intercept') applySlopeIntercept(); buildControls(); loop(); });
  buildControls(); draw();
}

/* ---------- GODOT 3D LAB — fixed wiring ----------
   BUG FIX (v7): the old builder embedded godot-lab-web/index.html in an
   iframe unconditionally. That export is 38 MB of binaries that are NOT
   committed to GitHub (the push tool takes text only), so on any hosted
   deployment the iframe 404s — the user reported "not working". The fix:
   probe for the export first (HEAD godot-lab-web/index.pck). If it exists,
   embed the real Godot lab. If it does not — or it fails to load — play a
   built-in in-page 3D lab instead (same physics, bounce/roll, dust, sound),
   and say so plainly. No dead iframe, ever. */
function buildGodotFallback(sim) {
  const st = { u: 25, ang: 45, g: 9.8, h: 10, target: 64, ball: null, t: 0, playing: false, bounce: 0, rollX: 0, rollV: 0, shots: [], flash: 0 };
  const W = 720, H = 420, horizon = 150, groundY = 380;
  const pred = () => ArjunaCalc.projectile(st.u, st.ang, st.g, st.h);
  // pseudo-3D: depth compresses with distance (z), ground is a perspective grid
  const proj3 = (x, y, z) => { const f = 1 / (1 + z / 220); return { x: 360 + (x - 360) * f, y: horizon + (y - horizon) * f, f }; };
  function draw() {
    const c = ctxOf(), t = nowSec();
    // sky + mountains + sun
    c.fillStyle = '#7ec8f7'; c.fillRect(0, 0, W, horizon);
    c.fillStyle = '#90a4ae'; c.beginPath(); c.moveTo(0, horizon); c.lineTo(120, 70); c.lineTo(240, horizon); c.moveTo(180, horizon); c.lineTo(340, 50); c.lineTo(500, horizon); c.moveTo(420, horizon); c.lineTo(580, 80); c.lineTo(720, horizon); c.fill();
    c.fillStyle = '#ffd54f'; c.beginPath(); c.arc(640, 50, 24, 0, 7); c.fill();
    drawClouds(c, t, W);
    // perspective ground grid
    c.fillStyle = '#4caf50'; c.fillRect(0, horizon, W, H - horizon);
    c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1;
    for (let i = -6; i <= 6; i++) { c.beginPath(); c.moveTo(360 + i * 14, horizon); c.lineTo(360 + i * 130, H); c.stroke(); }
    for (let z = 0; z < 8; z++) { const y = horizon + (z + 1) * (z + 1) * 4.4; c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
    // distance markers
    c.fillStyle = '#26221a'; c.font = '12px sans-serif';
    for (let m = 0; m <= 80; m += 10) { const p = proj3(360 + (m - 40) * 8, groundY, m * 2); c.fillText(m + ' m', p.x - 10, groundY + 20); }
    const s = 5; // scene scale for the 2D flight overlay
    const pv = { x: 90, y: groundY - st.h * s - 10 };
    // pedestal + cannon
    c.fillStyle = '#8d6e63'; c.fillRect(64, pv.y + 6, 52, groundY - pv.y);
    const th = st.ang * Math.PI / 180;
    c.save(); c.translate(pv.x, pv.y); c.rotate(-th); c.fillStyle = '#d32f2f'; c.fillRect(0, -11, 52, 22); c.fillStyle = '#7f0000'; c.fillRect(44, -13, 10, 26); c.restore();
    c.fillStyle = '#26221a'; c.beginPath(); c.arc(pv.x, pv.y, 9, 0, 7); c.fill();
    // target flag at range
    const tx = 90 + st.target * s;
    c.strokeStyle = '#26221a'; c.beginPath(); c.moveTo(tx, groundY - 40); c.lineTo(tx, groundY); c.stroke();
    c.fillStyle = '#c2410c'; c.fillRect(tx, groundY - 40, 22, 14);
    if (typeof draw3DChar === 'function') draw3DChar(c, 'kabir', { x: 40, y: groundY, s: 62, rot: 0.35, mood: st.playing ? 'cheer' : 'idle', t });
    // old shots
    st.shots.forEach(sh => { c.strokeStyle = 'rgba(57,73,171,.45)'; c.setLineDash([4, 4]); c.beginPath(); sh.forEach((pt, i) => { const x = 90 + pt[0] * s, y = groundY - pt[1] * s; i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); c.setLineDash([]); });
    // ball with height-aware shadow, bounce + roll after landing
    if (st.ball) {
      const b = st.ball;
      c.strokeStyle = '#3949ab'; c.setLineDash([3, 4]); c.beginPath();
      b.trail.forEach((pt, i) => { const x = 90 + pt[0] * s, y = groundY - pt[1] * s; i ? c.lineTo(x, y) : c.moveTo(x, y); });
      c.stroke(); c.setLineDash([]);
      const bx = 90 + b.x * s, by = groundY - b.y * s;
      drawShadow(c, bx, groundY + 2, 13 * Math.max(0.35, 1 - b.y / 70));
      c.fillStyle = '#ff9800'; c.beginPath(); c.arc(bx, by, 10, 0, 7); c.fill(); c.strokeStyle = '#7a4a00'; c.stroke();
    }
    if (st.flash > 0) { c.fillStyle = '#ffeb3b'; c.beginPath(); c.arc(pv.x + Math.cos(th) * 62, pv.y - Math.sin(th) * 62, 12 + st.flash, 0, 7); c.fill(); st.flash--; }
    const p = pred();
    setReadouts([['Range', fmt(p.R), 'm'], ['Max height', fmt(p.H), 'm'], ['Flight time', fmt(p.T), 's'], ['Launch height', fmt(st.h, 1), 'm']]);
  }
  function step() {
    if (!st.playing) return;
    const dt = (slowMode ? 0.5 : 1) / 60, b = st.ball; if (!b) return;
    if (st.bounce > 0 || st.rollV !== 0) {
      // bounce + roll phase (after first touchdown)
      b.x += st.rollV * dt; st.rollV *= 0.985;
      if (st.bounce > 0) { b.y = Math.abs(Math.sin(st.t * 9)) * st.bounce * 8; st.bounce *= 0.97; if (st.bounce < 0.05) { st.bounce = 0; b.y = 0; } }
      st.t += dt;
      if (Math.abs(st.rollV) < 0.2 && st.bounce === 0) { st.playing = false; setPaused(true); }
      return;
    }
    b.vx = b.vx === undefined ? st.u * Math.cos(st.ang * Math.PI / 180) : b.vx;
    b.vy = b.vy === undefined ? st.u * Math.sin(st.ang * Math.PI / 180) : b.vy;
    b.vy -= st.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; st.t += dt;
    b.trail.push([b.x, Math.max(0, b.y)]);
    if (b.y <= 0 && st.t > 0.05) {
      b.y = 0; st.bounce = 1; st.rollV = b.vx * 0.45;
      if (typeof Sound !== 'undefined') Sound.thud();
      document.getElementById('btn-play').textContent = '▶ Fire again';
      st.shots.push(b.trail.slice());
      const land = b.x, hit = Math.abs(land - st.target) <= 1;
      if (hit) win(sim, 'Bullseye in 3D! The ball landed ' + fmt(land) + ' m — right on the target.');
      else { Game.miss(); setTip('It landed at ' + fmt(land) + ' m. The target is at ' + fmt(st.target) + ' m.', 'think'); }
    }
  }
  function loop() { step(); draw(); if (current === sim) raf = requestAnimationFrame(loop); }
  stepFn = () => { if (!st.ball) { setTip('Fire once first, then Step moves it one frame at a time.'); return; } const was = st.playing; st.playing = true; step(); st.playing = was; draw(); };
  eraseFn = () => { st.shots = []; st.ball = null; st.playing = false; st.bounce = 0; st.rollV = 0; setPaused(true); document.getElementById('btn-play').textContent = '▶ Fire'; draw(); };
  const ctl = document.getElementById('controls'); ctl.innerHTML = '';
  ctl.appendChild(sliderRow('Launch angle', 5, 85, 1, st.ang, '°', v => { st.ang = v; }));
  ctl.appendChild(sliderRow('Initial speed', 5, 40, 1, st.u, 'm/s', v => { st.u = v; }));
  ctl.appendChild(sliderRow('Launch height', 0, 20, 0.5, st.h, 'm', v => { st.h = v; }));
  ctl.appendChild(sliderRow('Gravity', 1.6, 25, 0.1, st.g, 'm/s²', v => { st.g = v; }));
  ctl.appendChild(sliderRow('Target distance', 5, 90, 1, st.target, 'm', v => { st.target = v; }));
  ctl.appendChild(el('p', 'note', 'This is the built-in 3D lab — it plays everywhere, no 38 MB download. The full Godot lab (godot-lab-web/) is used automatically when its files are present on the server.'));
  document.getElementById('btn-play').onclick = () => {
    if (st.playing) { st.playing = false; setPaused(true); document.getElementById('btn-play').textContent = '▶ Resume'; return; }
    if (typeof Sound !== 'undefined') { Sound.boom(); Sound.whoosh(); }
    st.ball = { x: 0, y: st.h, trail: [[0, st.h]] }; st.t = 0; st.playing = true; st.bounce = 0; st.rollV = 0; st.flash = 6; setPaused(false);
    document.getElementById('btn-play').textContent = '⏸ Pause';
  };
  document.getElementById('btn-reset').onclick = () => { st.shots = []; st.ball = null; st.playing = false; st.bounce = 0; st.rollV = 0; setPaused(true); document.getElementById('btn-play').textContent = '▶ Fire'; document.getElementById('winbox').classList.remove('show'); };
  document.getElementById('btn-challenge').onclick = () => { setTip('Challenge: land within 1.0 m of the flag at ' + fmt(st.target) + ' m.'); };
  setTheory('<details open><summary>Theory — in one breath</summary><p>Same physics as the 2D lab: <code>T = (u·sinθ + √((u·sinθ)² + 2gh)) / g</code>, <code>R = u·cosθ · T</code>, <code>H = h + (u·sinθ)² / 2g</code>. 25 m/s, 45°, g = 9.8 → h = 0 m: R = 63.78 m, H = 15.94 m, T = 3.61 s; h = 10 m: R = 72.56 m, H = 25.94 m, T = 4.10 s. After landing the ball bounces and rolls — that is the Godot-style touch.</p></details>');
  loop(); draw();
}
function buildGodotProjectile(sim) {
  modeTiles(sim, mode => {
    setTip(sim.tip);
    const cv = document.getElementById('canvas'); if (cv) cv.style.display = '';
    document.querySelectorAll('.transport, .readouts').forEach(e => { e.style.display = ''; });
    // Probe for the compiled Godot export before embedding it. If the
    // 38 MB binaries are not on the server (they cannot be committed
    // through the text-only GitHub tool), do NOT show a dead iframe —
    // play the built-in 3D lab instead.
    const probe = (typeof fetch !== 'undefined') ? fetch('godot-lab-web/index.pck', { method: 'HEAD' }) : Promise.reject(new Error('no fetch'));
    probe.then(res => {
      if (!res || !res.ok) throw new Error('export missing (HTTP ' + (res && res.status) + ')');
      const stage = document.querySelector('.stage');
      if (stage && !document.getElementById('godot-frame')) {
        const wrap = document.createElement('div'); wrap.id = 'godot-frame';
        wrap.innerHTML =
          '<iframe src="godot-lab-web/index.html" title="3D Projectile Lab powered by Godot" ' +
          'style="width:100%;height:560px;border:2px solid #1565c0;border-radius:12px;background:#0b1526" allowfullscreen></iframe>' +
          '<p style="margin:8px 2px;font-size:14px;color:var(--ink-soft)">3D lab powered by the Godot game engine (v4.7.2). ' +
          'It needs WebGL and downloads about 38 MB the first time. ' +
          '<a href="godot-lab-web/index.html" target="_blank" rel="noopener">Open in full screen</a> · ' +
          'If it does not load on your device, use the 2D <a href="#/projectile">Projectile Motion</a> sim instead — same physics, same numbers.</p>';
        stage.insertBefore(wrap, cv);
        if (cv) cv.style.display = 'none';
        document.querySelectorAll('.transport, .readouts').forEach(e => { e.style.display = 'none'; });
      }
      setTheory('<details open><summary>Theory — the same physics, in 3D</summary>' +
        '<p>The Godot lab launches a real rigid body from (0, h, 0) with v = speed · (cos θ, sin θ) under the gravity you pick, ' +
        'and it collides with the ground and the target — it bounces, rolls and stops, with dust on impact. ' +
        'T = (u·sinθ + √((u·sinθ)² + 2gh)) / g, R = u·cosθ · T, H = h + (u·sinθ)² / 2g.</p>' +
        '<p>Verified against the textbook numbers (headless Godot run): 25 m/s, 45°, g = 9.8 — ' +
        'h = 0 m → measured R = 63.64 m, H = 15.80 m, T = 3.62 s (textbook 63.78 / 15.94 / 3.61); ' +
        'h = 10 m → measured R = 72.48 m, H = 25.80 m, T = 4.12 s (textbook 72.56 / 25.94 / 4.10); ' +
        'h = 20 m → measured R = 79.55 m (textbook 79.77). Within 1% — the tiny gap is the game engine stepping the physics 60 times a second.</p>' +
        '<p>Project source: <code>godot-lab/</code> in the repo (Godot 4.7.2). The compiled web export is binary (.wasm/.pck), ' +
        'so it is served from the site when present, not committed through the text-only GitHub tool — build it with the Godot editor if you want it locally.</p></details>');
      document.getElementById('controls').innerHTML =
        '<p style="font-size:14px">All controls live inside the 3D lab: Launch angle, Initial speed, Launch height (0–20 m), ' +
        'Gravity (Earth / Moon / Mars / Jupiter), Target distance, Fire, sound toggle and follow-ball camera. ' +
        'Kabir cheers when you hit the flag — +100 points.</p>';
    }).catch(() => {
      setTip('The Godot export is not on this server (its 38 MB binaries cannot be committed through GitHub’s text-only tool), so here is the built-in 3D lab instead — same physics, same numbers, and it always plays.');
      buildGodotFallback(sim);
    });
  });
}

const SIM_BUILDERS = { projectile: buildProjectile, pendulum: buildPendulum, ohms: buildOhms, lens: buildLens, titration: buildTitration, quadratic: buildQuadratic, unitcircle: buildUnitCircle, 'godot-projectile': buildGodotProjectile, skatepark: buildSkatePark, balancing: buildBalancing, graphinglines: buildGraphingLines };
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
  built: 'Projectile, 3D Projectile Lab (Godot), Pendulum, Ohm’s Law, Lens, pH & Titration, Quadratic, Unit Circle, Kinematics, Laws of Motion, Work & Energy, Gravitation, Thermodynamics (ideal gas), Waves, Electrostatics, Magnetism, Mirrors, Spring SHM, Rotational Motion, AC Circuits, Mole Concept, Bohr Atom, Periodic Trends, Equilibrium, Kinetics, Electrochemistry, Alkanes, Trig Graphs, Complex Numbers, Matrices, Probability, Sequences, Derivatives, Integrals, Vectors.',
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
  if (stepBtn) { setPaused(true); stepBtn.addEventListener('click', () => { if (!pausedState) return; if (typeof stepFn === 'function') stepFn(); else setTip('This sim updates live as you drag — use a slider or the Play button to move it.'); }); }
  const rr = document.getElementById('btn-reset-round');
  if (rr) rr.addEventListener('click', () => { const r = document.getElementById('btn-reset'); if (r) r.click(); });
  const zo = document.getElementById('zoom-out'), zi = document.getElementById('zoom-in');
  if (zo) zo.addEventListener('click', () => { zoomLevel = Math.max(0.8, zoomLevel - 0.25); applyZoom(); });
  if (zi) zi.addEventListener('click', () => { zoomLevel = Math.min(1.5, zoomLevel + 0.25); applyZoom(); });
  initToolbox();
  renderSubjectRows();
  renderFilterAccordions();
  const sortSel = document.getElementById('sort-sel');
  if (sortSel) sortSel.addEventListener('change', () => { FILTER.sort = sortSel.value; applyBrowseFilters(); });
  const vt = document.getElementById('view-toggle');
  if (vt) vt.addEventListener('click', () => { FILTER.view = FILTER.view === 'grid' ? 'list' : 'grid'; vt.textContent = FILTER.view === 'grid' ? '▦ Grid' : '☰ List'; applyBrowseFilters(); });
  const cf = document.getElementById('clear-filters');
  if (cf) cf.addEventListener('click', () => { FILTER.subjects = []; FILTER.grades = []; FILTER.release = 'all'; FILTER.q = ''; const sb = document.getElementById('search-browse'); if (sb) sb.value = ''; renderFilterAccordions(); applyBrowseFilters(); });
  const sb2 = document.getElementById('search-browse');
  if (sb2) sb2.addEventListener('input', () => { FILTER.q = sb2.value.trim().toLowerCase(); applyBrowseFilters(); });
  const hs = document.getElementById('hdr-search');
  if (hs) hs.addEventListener('input', () => { FILTER.q = hs.value.trim().toLowerCase(); renderLibrary('all', FILTER.q); });
  const signin = document.getElementById('nav-signin');
  if (signin) signin.addEventListener('click', e => { e.preventDefault(); const n = document.getElementById('signin-note'); if (n) { n.hidden = !n.hidden; } });
  const fl = document.getElementById('foot-lang');
  if (fl) fl.addEventListener('change', () => setLang(fl.value));
  applyBrowseFilters();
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
