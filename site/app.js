/* Arjuna PCM Simulation — standalone, play-first.
   Original code, art and character. Physics checked against known answers.
   Design principles (inspired by PhET, not copied): picture-tile home per sim,
   no instructions first, drag objects directly, chunky controls on the right,
   linked vectors / graphs / numbers, old results persist for comparison. */
'use strict';
/* ---------- pure calculations — testable, no DOM ---------- */
const ArjunaCalc = {
  projectile(u, deg, g) {
    const th = deg * Math.PI / 180;
    return { R: u*u*Math.sin(2*th)/g, H: u*u*Math.sin(th)**2/(2*g), T: 2*u*Math.sin(th)/g };
  },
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
  inp.addEventListener('input', () => { out.textContent = inp.value + ' ' + unit; oninput(parseFloat(inp.value)); });
  const btns = d.querySelectorAll('.step-btn');
  if (btns[0]) btns[0].addEventListener('click', () => glideTo(inp, out, Math.max(min, parseFloat(inp.value) - step), unit, oninput));
  if (btns[1]) btns[1].addEventListener('click', () => glideTo(inp, out, Math.min(max, parseFloat(inp.value) + step), unit, oninput));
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
  const st = { u: 25, ang: 45, g: 9.8, target: 64, drag: false, vectors: false, shots: [], ball: null, t: 0, playing: false, flash: 0 };
  const W = 720, H = 420, ground = 360, ox = 70, oy = ground;
  const scale = () => Math.min(6.2, (W - 140) / Math.max(ArjunaCalc.projectile(st.u, st.ang, st.g).R, st.target + 8, 30));
  function fire() {
    const p = ArjunaCalc.projectile(st.u, st.ang, st.g);
    st.ball = { x: 0, y: 0, vx: st.u * Math.cos(st.ang * Math.PI / 180), vy: st.u * Math.sin(st.ang * Math.PI / 180), trail: [] };
    st.t = 0; st.playing = true; st.flash = 6;
    document.getElementById('btn-play').textContent = '⏸ Pause';
  }
  function draw() {
    const c = ctxOf(), s = scale();
    // sky + ground, PhET-bright flat scene — sun with slow rays, drifting clouds
    const tNow = nowSec();
    c.fillStyle = '#7ec8f7'; c.fillRect(0, 0, W, 300);
    c.fillStyle = '#ffd54f'; c.beginPath(); c.arc(620, 56, 26, 0, 7); c.fill();
    c.strokeStyle = 'rgba(255,213,79,.8)'; c.lineWidth = 3;
    for (let i = 0; i < 8; i++) { const a = tNow * 0.15 + i * Math.PI / 4; c.beginPath(); c.moveTo(620 + Math.cos(a) * 32, 56 + Math.sin(a) * 32); c.lineTo(620 + Math.cos(a) * 42, 56 + Math.sin(a) * 42); c.stroke(); }
    drawClouds(c, tNow, W);
    c.fillStyle = '#4caf50'; c.fillRect(0, ground, W, H - ground);
    c.fillStyle = '#388e3c'; c.fillRect(0, ground, W, 6);
    // distance ruler
    c.fillStyle = '#26221a'; c.font = '12px sans-serif';
    for (let m = 0; m <= 90; m += 10) { const x = ox + m * s; c.fillRect(x, ground, 1, 8); c.fillText(m + ' m', x - 10, ground + 22); }
    // target: red-white rings + flag (with a soft ground shadow for depth)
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
    c.fillStyle = '#ff7043'; c.fillRect(tx + 39, ground - 26, 10, 8); // orange shorts
    // old arcs persist for comparison
    st.shots.forEach(sh => {
      c.strokeStyle = 'rgba(57,73,171,.45)'; c.setLineDash([4, 4]); c.beginPath();
      sh.forEach((p, i) => { const x = ox + p[0] * s, y = oy - p[1] * s; i ? c.lineTo(x, y) : c.moveTo(x, y); });
      c.stroke(); c.setLineDash([]);
      const last = sh[sh.length - 1]; c.fillStyle = '#ff9800'; c.beginPath(); c.arc(ox + last[0] * s, oy - last[1] * s, 5, 0, 7); c.fill();
    });
    // cannon on pedestal, draggable barrel
    const th = st.ang * Math.PI / 180;
    c.fillStyle = '#8d6e63'; c.fillRect(ox - 26, ground - 8, 52, 10);
    c.save(); c.translate(ox, oy - 14); c.rotate(-th);
    c.fillStyle = '#d32f2f'; c.fillRect(0, -11, 52, 22); c.fillStyle = '#7f0000'; c.fillRect(44, -13, 10, 26);
    c.restore();
    c.fillStyle = '#26221a'; c.beginPath(); c.arc(ox, oy - 14, 9, 0, 7); c.fill();
    // grey angle arc
    c.strokeStyle = '#616161'; c.lineWidth = 2; c.beginPath(); c.arc(ox, oy - 14, 58, -th, 0); c.stroke();
    c.fillStyle = '#26221a'; c.font = 'bold 13px sans-serif'; c.fillText(st.ang + '°', ox + 62, oy - 34);
    if (st.flash > 0) { c.fillStyle = '#ffeb3b'; c.beginPath(); c.arc(ox + Math.cos(th) * 62, oy - 14 - Math.sin(th) * 62, 14 + st.flash, 0, 7); c.fill(); st.flash--; }
    // ball + trail + vectors
    if (st.ball) {
      const b = st.ball;
      c.strokeStyle = '#3949ab'; c.setLineDash([3, 4]); c.beginPath();
      b.trail.forEach((p, i) => { const x = ox + p[0] * s, y = oy - p[1] * s; i ? c.lineTo(x, y) : c.moveTo(x, y); });
      c.stroke(); c.setLineDash([]);
      const bx = ox + b.x * s, by = oy - b.y * s;
      // shadow shrinks as the pumpkin climbs — that is what makes it feel heavy
      drawShadow(c, bx, ground + 2, 13 * Math.max(0.35, 1 - b.y / 70));
      // fading trail dots behind the pumpkin
      b.trail.slice(-14).forEach((p, i) => { c.fillStyle = 'rgba(255,152,0,' + (0.15 + i * 0.045) + ')'; c.beginPath(); c.arc(ox + p[0] * s, oy - p[1] * s, 3 + i * 0.25, 0, 7); c.fill(); });
      if (st.vectors) {
        const vx = b.vx, vy = b.vy, vm = Math.hypot(vx, vy) || 1;
        c.strokeStyle = '#2e7d32'; c.lineWidth = 3; c.beginPath(); c.moveTo(bx, by); c.lineTo(bx + vx / vm * 46, by - vy / vm * 46); c.stroke();
        c.strokeStyle = '#b3261e'; c.beginPath(); c.moveTo(bx, by); c.lineTo(bx, by + 34); c.stroke();
        c.fillStyle = '#2e7d32'; c.font = '12px sans-serif'; c.fillText('v', bx + vx / vm * 50, by - vy / vm * 50);
      }
      c.fillStyle = '#ff9800'; c.beginPath(); c.arc(bx, by, 9, 0, 7); c.fill(); c.strokeStyle = '#7a4a00'; c.stroke();
    }
    // impact dust: expanding, fading rings where the pumpkin landed
    if (st.dustT) {
      const age = nowSec() - st.dustT;
      if (age < 0.8) {
        const dx = ox + st.dustX * s;
        c.strokeStyle = 'rgba(141,110,99,' + (0.7 * (1 - age / 0.8)) + ')'; c.lineWidth = 3;
        c.beginPath(); c.arc(dx, ground - 4, 6 + age * 34, 0, 7); c.stroke();
        c.beginPath(); c.arc(dx, ground - 4, 3 + age * 20, 0, 7); c.stroke();
      }
    }
    const p = ArjunaCalc.projectile(st.u, st.ang, st.g);
    setReadouts([['Range', fmt(p.R), 'm'], ['Max height', fmt(p.H), 'm'], ['Flight time', fmt(p.T), 's'], ['Target', fmt(st.target), 'm']]);
  }
  function step() {
    if (!st.playing) return;
    const dt = (slowMode ? 0.5 : 1) / 60, b = st.ball; if (!b) return;
    let ax = 0, ay = -st.g;
    if (st.drag) { const k = 0.02, sp = Math.hypot(b.vx, b.vy); ax = -k * sp * b.vx; ay = -st.g - k * sp * b.vy; }
    b.vx += ax * dt; b.vy += ay * dt; b.x += b.vx * dt; b.y += b.vy * dt; st.t += dt;
    b.trail.push([b.x, Math.max(0, b.y)]);
    if (b.y <= 0) {
      b.y = 0; st.playing = false;
      st.dustT = nowSec(); st.dustX = b.x; // impact dust burst
      document.getElementById('btn-play').textContent = '▶ Fire again';
      st.shots.push(b.trail.slice());
      const land = b.x, hit = Math.abs(land - st.target) <= 1;
      if (hit) win(sim, 'Bullseye! The pumpkin landed ' + fmt(land) + ' m — right on the target.');
      else { Game.miss(); setTip(Math.abs(land - st.target) < 6 ? 'So close — ' + fmt(land) + ' m! Nudge the speed a little and fire again.' : 'It landed at ' + fmt(land) + ' m. The target is at ' + fmt(st.target) + ' m — change the angle or speed.', 'think'); }
    }
  }
  function loop() { step(); draw(); if (current === sim) raf = requestAnimationFrame(loop); }
  stepFn = () => { if (!st.ball) { setTip('Fire once first, then Step moves the pumpkin one frame at a time.'); return; } const was = st.playing; st.playing = true; step(); st.playing = was; draw(); };
  eraseFn = () => { st.shots = []; st.ball = null; st.playing = false; document.getElementById('btn-play').textContent = '▶ Fire'; draw(); setTip('Old arcs erased — fire again to compare fresh shots.'); };
  const ctl = document.getElementById('controls');
  ctl.appendChild(sliderRow('Launch angle', 5, 85, 1, st.ang, '°', v => { st.ang = v; }));
  ctl.appendChild(sliderRow('Initial speed', 5, 40, 1, st.u, 'm/s', v => { st.u = v; }));
  ctl.appendChild(sliderRow('Gravity', 1.6, 25, 0.1, st.g, 'm/s²', v => { st.g = v; }));
  ctl.appendChild(sliderRow('Target distance', 20, 90, 1, st.target, 'm', v => { st.target = v; }));
  ctl.appendChild(checkRow('Show velocity & gravity vectors', false, v => { st.vectors = v; }));
  ctl.appendChild(checkRow('Air resistance (Drag mode)', false, v => { st.drag = v; }));
  document.getElementById('btn-play').onclick = () => { if (st.playing) { st.playing = false; document.getElementById('btn-play').textContent = '▶ Resume'; } else fire(); };
  document.getElementById('btn-reset').onclick = () => { st.shots = []; st.ball = null; st.playing = false; document.getElementById('btn-play').textContent = '▶ Fire'; document.getElementById('winbox').classList.remove('show'); setTip(sim.tip); };
  document.getElementById('btn-challenge').onclick = () => { setTip('Challenge: land within 1.0 m of the flag at ' + fmt(st.target) + ' m. Hint: 45° gives the longest range — for a shorter target, lower the speed.'); };
  // drag the cannon barrel to aim
  canvas().onpointerdown = e => {
    const r = canvas().getBoundingClientRect(), x = (e.clientX - r.left) * 720 / r.width, y = (e.clientY - r.top) * 420 / r.height;
    const dx = x - ox, dy = (oy - 14) - y;
    if (Math.hypot(dx, dy) < 90) {
      const move = ev => { const mx = (ev.clientX - r.left) * 720 / r.width, my = (ev.clientY - r.top) * 420 / r.height; st.ang = Math.max(5, Math.min(85, Math.round(Math.atan2((oy - 14) - my, mx - ox) * 180 / Math.PI))); const inp = ctl.querySelectorAll('input[type=range]')[0]; inp.value = st.ang; inp.dispatchEvent(new Event('input')); };
      // on release the barrel snaps to the nearest 5° with a smooth glide — no jitter
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up);
        const snapped = Math.max(5, Math.min(85, Math.round(st.ang / 5) * 5));
        const inp = ctl.querySelectorAll('input[type=range]')[0], out = ctl.querySelectorAll('output')[0];
        if (inp && out && snapped !== st.ang) glideTo(inp, out, snapped, '°', v => { st.ang = v; });
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    }
  };
  setTheory('<details open><summary>Theory — in one breath</summary><p>Horizontal and vertical motion are independent. Range <code>R = u²·sin2θ / g</code>, height <code>H = u²·sin²θ / 2g</code>, time <code>T = 2u·sinθ / g</code>. 45° gives maximum range (no air). Drag mode adds air resistance, so the arc is no longer a perfect parabola.</p></details><details><summary>Check it yourself</summary><p>u = 25 m/s, θ = 45°, g = 9.8 → R = 63.78 m, H = 15.94 m, T = 3.61 s.</p></details>');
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
    st.w += -(st.g / st.L) * Math.sin(st.th) * dt;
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

/* ---------- builders + init ---------- */
const SIM_BUILDERS = { projectile: buildProjectile, pendulum: buildPendulum, ohms: buildOhms, lens: buildLens, titration: buildTitration, quadratic: buildQuadratic, unitcircle: buildUnitCircle };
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
  { cls: 'Class 9', ch: 'Motion · Force & Laws of Motion · Gravitation', sims: ['projectile', 'pendulum'], note: 'Start here: how things move.' },
  { cls: 'Class 10', ch: 'Electricity · Light: Reflection & Refraction · Acids, Bases & Salts', sims: ['ohms', 'lens', 'titration'], note: 'Circuits, lenses and pH — the board-exam core.' },
  { cls: 'Class 11', ch: 'Kinematics · Laws of Motion · Work, Energy & Power · Oscillations · Equilibrium · Trigonometry', sims: ['projectile', 'pendulum', 'unitcircle', 'titration'], note: 'The JEE foundation year.' },
  { cls: 'Class 12', ch: 'Current Electricity · Ray Optics · Electrochemistry · Chemical Kinetics · Calculus', sims: ['ohms', 'lens', 'titration', 'quadratic'], note: 'Board + entrance depth.' },
  { cls: 'JEE', ch: 'Mechanics · E&M · Optics · Physical Chemistry · Algebra & Calculus', sims: ['projectile', 'pendulum', 'ohms', 'lens', 'titration', 'quadratic', 'unitcircle'], note: 'All seven sims, timed challenges.' },
  { cls: 'MHT CET', ch: 'Maharashtra State Board Class 11–12 PCM syllabus', sims: ['projectile', 'ohms', 'lens', 'quadratic', 'unitcircle'], note: 'Speed + accuracy: short, sharp challenges.' }
];
const FORMULAS = [
  { t: 'Projectile', f: 'R = u²·sin2θ / g · H = u²·sin²θ / 2g · T = 2u·sinθ / g' },
  { t: 'Pendulum', f: 'T = 2π√(L/g)' },
  { t: 'Ohm’s Law', f: 'V = IR · P = VI = I²R' },
  { t: 'Lens', f: '1/f = 1/v − 1/u · m = −v/u' },
  { t: 'pH', f: 'pH = −log₁₀[H⁺] · pH + pOH = 14' },
  { t: 'Quadratic', f: 'x = (−b ± √(b²−4ac)) / 2a · vertex x = −b/2a' },
  { t: 'Unit circle', f: 'sin²θ + cos²θ = 1 · tan θ = sin θ / cos θ' }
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
  { q: 'Power in a circuit can also be written as…?', a: 'P = I²R and P = V²/R.' }
];
const I18N = {
  en: { hero_title: 'Play with simulations.', hero_lede: 'Physics, Chemistry and Maths you can touch — fire a cannon, swing a pendulum, wire a circuit. Built for Class 9–12, JEE and MHT CET, in the NCERT spirit of learning by doing.', hero_cta: 'Explore Our Sims', daily_title: 'Today’s challenge' },
  mr: { hero_title: 'विज्ञान खेळून शिका.', hero_lede: 'भौतिकशास्त्र, रसायनशास्त्र आणि गणित — तोफ डागा, लंबक हलवा, परिपथ जोडा. इयत्ता ९–१२, JEE आणि MHT CET साठी, NCERT च्या “करून शिका” भावनेने.', hero_cta: 'शिकायला सुरुवात करा', daily_title: 'आजचे आव्हान' },
  hi: { hero_title: 'विज्ञान को खेलकर सीखें।', hero_lede: 'भौतिकी, रसायन और गणित — तोप चलाएँ, लोलक झुलाएँ, परिपथ बनाएँ। कक्षा ९–१२, JEE और MHT CET के लिए, NCERT की “करके सीखो” भावना से।', hero_cta: 'सीखना शुरू करें', daily_title: 'आज की चुनौती' }
};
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
    '<li>🏅 Badges: ' + (s.badges.length ? s.badges.length + ' / 7 sims — ' + s.badges.join(', ') : 'none yet') + '</li>' +
    '<li>Sims completed: ' + s.badges.length + ' of 7</li>';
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
  renderPaths(); renderFormulas(); renderDaily(); renderLeader(); showCard(); renderBrowseLists(); renderCrew();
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
