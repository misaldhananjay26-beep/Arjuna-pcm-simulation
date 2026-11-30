# Arjuna PCM Simulation — standalone play-first site

By Arjuna Enterprises — *Learn by Exploring*. For Class 9–12, JEE and MHT CET.

This is a standalone static site (plain HTML/CSS/JS, no build step, no dependencies).
It is the playable, PhET-style version of Arjuna PCM Simulation, built separately
from the Muse fullstack artifact of the same name.

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Or just open `index.html` in a browser (all features work from `file://` except
nothing is needed from a server — there is no backend).

## What is in it

- Home playground: clean first page (one hero, one “Start Learning” button), searchable
  library of 7 game-sims, points / levels / streaks / badges saved in localStorage,
  guide character **Arjun** (original SVG character).
- Class paths: Class 9, 10, 11, 12, JEE, MHT CET — mapped to NCERT / CBSE chapters,
  NEP 2020 competency-based learning, learning by doing.
- Study tools: formula sheets, flip revision cards, teacher demo mode (big canvas,
  big numbers), daily challenge (changes every day), personal-best board.
- Languages: English, Marathi (मराठी) and Hindi (हिन्दी) for the home page.
- Offline: a service worker (`sw.js`) caches the site shell for patchy connections.
  Made by Dhananjay Misal — see the footer on the site for Instagram, LinkedIn and X.
- Each sim opens on picture tiles (Intro / Vectors / Energy / Lab …) — tap one and
  you are straight into play, no instructions first.
- Sims (all Canvas, Play/Pause/Reset, sliders on the right, live linked numbers):
  1. Projectile Motion — draggable cannon, target, old arcs persist, vectors, drag mode
  2. Pendulum Lab — draggable bob, ruler, protractor, live KE/PE/heat bars, period trace
  3. Ohm's Law Circuit — drag battery/resistor, electron-flow dots, bulb brightness
  4. Lens & Ray Diagrams — draggable candle, real/virtual image, lens formula
  5. pH Explorer & Titration — pH slider, burette, flask, pH curve, equivalence 20.0 mL
  6. Quadratic Explorer — roots, vertex, discriminant
  7. Unit Circle — draggable angle point, sin/cos/tan bars and sine wave
- Every sim has a challenge checked against the actual simulation result
  (+50 points, streak, badge, Arjun cheers, confetti).

## v3 — PhET structure, end to end (reverse-engineered, not copied)

- **Landing page:** illustrated banner (original SVG scene: Arjun, cannon, pendulum,
  atom), big “Play with simulations.” heading, one navy “Explore Our Sims” button,
  then the searchable library. Clean first page kept, footer still says
  “Made by Dhananjay Misal” with his exact Instagram / LinkedIn / X links.
- **Browse page (`#/browse`):** subject list with sim counts, class-path links,
  its own search + subject filters, cards with title, description, class level, Play.
- **Every sim opens on a picture-tile home** (Intro / Vectors / Energy / Lab …),
  each tile illustrated with the sim's own scene — no instructions first, tap a tile
  and you are straight into play. A dark bottom bar (Home · sim name · mode tabs ·
  Arjun) lets you switch modes mid-sim.
- **Play scenes:** toy-like scenes, draggable objects, chunky transport (red Fire /
  Play, blue Step, yellow Erase, orange Reset, Slow/Normal toggle), cream control
  panel on the side, live linked vectors/graphs/numbers, old arcs persist, and a
  Toolbox (Ruler strip, Stopwatch, Grid) above the canvas.
- All 7 sims, gamification, NCERT paths, formulas, revision cards, teacher demo,
  EN/MR/HI, daily challenge and offline service worker are unchanged from v2.

## v4 — animated characters, richer scenes, buttery controls

- **Four animated characters, not one static face:** Arjun (teal lab coat,
  goggles, flask), Priya (purple apron, test tube), Kabir (orange helmet,
  cannon), Meera (yellow outfit, protractor + compass). Each guides the sims
  they love, appears in the sim's tip box, blinks, bobs, waves, thinks (head
  tilt), points at the important slider, and jumps for joy when you win. All
  original flat-vector SVG animated with CSS keyframes +
  `requestAnimationFrame` — the same technique PhET uses. Blender is not
  installed here and heavy 3D would be slow on low-cost phones.
- **Character art reference:** the four guides were designed in Canva as
  original flat-vector art
  ([Canva design](https://www.canva.com/M/MAHcWUaNil0)) — the animated SVG
  characters are hand-built versions of those same designs (the Canva image
  itself is static, so all blinking / waving / cheering happens in code). A
  lightweight copy of the group portrait (1200 px, ~86 KB JPEG, downscaled
  from the 2.1 MB original) is shown in the “Meet your lab crew” section,
  embedded directly in the page as a data URI — the GitHub snapshot push only
  accepts UTF-8 text files, so a separate binary image file cannot be pushed
  that way. The optimized file is kept at `characters/crew.jpg` as the source
  of the embedded image; the full-size source PNG is not shipped.
- **Richer scenes:** drifting clouds, a sun with slow rays, ground shadows
  that shrink as objects climb, a fading pumpkin trail and an impact dust
  burst, a wooden pendulum stand, a glowing bulb with sparks at high current,
  a flickering candle flame, rising bubbles in the pH beaker, and ghost points
  trailing the unit-circle point. Particle confetti bursts on every win.
- **Buttery controls:** every slider now glides with ease-out easing and has
  ◀ ▶ step buttons (one tap = exactly one step, smoothly); buttons have press
  feedback; dragging the cannon barrel or the circle point snaps to the
  nearest 5° on release; slow-motion (½×) and single-frame Step are in every
  sim's transport bar; scenes run at 60fps via `requestAnimationFrame`.
- All 7 sims keep exact physics, the PhET structure (hero, Browse,
  picture-tile sim homes), gamification, NCERT paths, formulas, revision
  cards, teacher demo, EN/MR/HI, daily challenge and offline service worker
  (cache bumped to `arjuna-v4`). Clean first page and the
  “Made by Dhananjay Misal” footer with his exact social links are unchanged.

## Physics checks (run `node tests.js`)

- Projectile u=25 m/s, 45°, g=9.8 → R=63.78 m, H=15.94 m, T=3.61 s
- Pendulum L=1.0 m, g=9.8 → T=2.01 s
- Ohm's law V=9, R=4.5 → I=2.0 A, P=18 W
- Lens f=10 cm, u=15 cm → v=30 cm, m=−2
- Titration 25 mL 0.080 M HCl + 20.0 mL 0.100 M NaOH → pH 7
- Quadratic a=1, b=−1, c=−6 → roots −2 and 3
- Unit circle 45° → sin=cos=0.707

## Deploy

Static hosting only. In the GitHub repo these files live under `site/`
(the repo root keeps the product README and `docs/`). On Vercel: create a
project from the GitHub repo `misaldhananjay26-beep/Arjuna-pcm-simulation`
with Root Directory set to `site`. No build command, no environment variables,
no domain purchase needed.

## Design note

Play-first principles are inspired by PhET Interactive Simulations
(implicit scaffolding, drag objects, make the invisible visible, immediate
feedback, old results persist). All code, art, text and the character Arjun
are original Arjuna Enterprises work. No PhET code, assets, characters or
text are used. PhET has no mascot/guide — Arjun is Arjuna's unique addition.

## v5 (2026-11-30)
- Projectile fixed: launch height slider 0–20 m + drag the cannon vertically, height ruler, gravity selector (Earth/Moon/Mars/Jupiter), draggable target, mass & air-drag controls. Physics now includes h: T=(u·sinθ+√((u·sinθ)²+2gh))/g, R=u·cosθ·T, Hmax=h+(u·sinθ)²/2g.
- Verified: u=25, 45°, g=9.8, h=0 → R=63.78 m, H=15.94 m, T=3.61 s; h=10 → R=72.56 m, H=25.94 m, T=4.10 s.
- 3D characters in code (low-poly canvas 3D, no Blender): Arjun, Priya, Kabir, Meera turn, wave and cheer on the home page; flat SVG crew remains in lite mode.
- Web Audio sound effects (synthesised, no files): cannon boom + whoosh, landing thud, win chime, clicks, slider ticks, pendulum tick, correct ding. Mute/volume toggle in the bottom bar.
- Library grew from 7 to 34 sims: + Kinematics, Laws of Motion, Work & Energy, Gravitation, Thermodynamics, Waves, Electrostatics, Magnetism, Mirrors, Spring SHM, Rotational Motion, AC, Mole Concept, Bohr Atom, Periodic Trends, Equilibrium, Kinetics, Electrochemistry, Alkanes, Trig Graphs, Complex Numbers, Matrices, Probability, Sequences, Derivatives, Integrals, Vectors.
- Coverage section on the home page honestly lists built vs planned topics. Full syllabus is ~150 topics; 34 are built in this pass.
