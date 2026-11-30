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

## v7 — PhET-matching rebuild (2026-11-30)
- Rebuilt end-to-end from a deep study of PhET's platform (`phet-study-2026-11-30.md`): structure and behaviour only — all code, art, text and characters are original Arjuna Enterprises work; no PhET code, assets, characters or text are used.
- **Bug fixed first:** the Godot 3D lab card embedded its export unconditionally, but the 38 MB export binaries cannot be committed with the text-only GitHub push tool, so the card would 404 on any deployment built from the repo. The card now probes for the export (`fetch HEAD godot-lab-web/index.pck`); if it is there it plays the real Godot lab, otherwise it plays a built-in in-page 3D lab (perspective ground grid, cannon, ball with bounce/roll after landing, dust, same physics) and says so plainly. No dead iframe ever.
- **Homepage like PhET's:** sticky white header (logo left; nav SIMULATIONS / TEACHING / INITIATIVES / DONATE, search, Sign in — Sign in explains nothing is needed, everything is free and on-device); centred hero with one EXPLORE OUR SIMS button and a real counters line (38 sims, 3 languages); five subject tiles (PHYSICS blue, MATH & STATISTICS green, CHEMISTRY pink, EARTH & SPACE teal, BIOLOGY purple — Biology has no sims yet and says "planned", never a dead link); Teaching Resources, Initiatives (low-bandwidth/offline, three languages, learn-by-doing), and a "Free — No Donation Needed" section; dark-purple footer with columns, language dropdown, social icons, "Made by Dhananjay Misal".
- **Library like PhET's:** Browse rows by subject (horizontal strips, title + zoom "+" on hover, EXPLORE MORE per row); Filter page with left-rail collapsible checkbox accordions (SUBJECT with sub-topics, GRADE LEVEL, COMPATIBILITY, RELEASE TYPE, INCLUSIVE FEATURES, LOCALE), results count, grid/list toggle, Sort by Newest/A–Z/Z–A, Clear Filters; cards carry small badges and a pink NEW! ribbon on the Godot lab.
- **Shared sim shell like PhET's:** home screen BLACK background, sim title large white top-left, FIRST screen's tile LARGE on the left, other screens smaller to the right, screen names in YELLOW (selected/hover = yellow border); BLACK bottom nav bar with a thumbnail + label per screen (active highlighted yellow); magnifier −/+ zoom top-left; large ORANGE circular reset; transport bar with BLUE circular pause, Step enabled only while paused, Normal/Slow radios; right-hand cream panels with typeable numeric value boxes, sliders with ◀ ▶ steppers and endpoint labels, spinner coefficients, GREYED disabled states instead of errors; draggable toolbox (blue Time/Range/Height box + yellow tape measure).
- **Projectile Motion Intro/Vectors/Drag/Lab exactly per the study:** blue sky, dark-grey road with yellow dashed centre line, green grass, red/yellow cannon on a grey circular platform, scale man, red/white target ring labelled with its distance, "0 m" at the cannon. Intro defaults: 10 m platform, 15 m/s, 0°, target 15.0 m, Pumpkin 5 kg/0.37 m, Air Resistance off (Drag Coefficient 0.60 greyed), Velocity/Acceleration Vectors Total/Components, yellow eraser, red fire button, BLUE DOTTED trajectory that persists until erased, small blue readout box (Time/Range/Height). Vectors: ground, 80°, 18 m/s, Cannonball, drag on at 0.47, velocity green / acceleration yellow / force black checkboxes. Drag: full drag-coefficient slider + altitude + diameter/mass. Lab: read-only "Initial Values" panel, Mass 17.60 kg slider 1–31, Diameter 0.18 m, Gravity 9.81, Altitude 0 m greyed; set initial values by dragging the cannon/angle. Launch height (0–20 m slider + drag cannon vertically) kept from the user's earlier bug report. Physics unchanged and re-verified: h=0 → R=63.78 m, H=15.94 m, T=3.61 s; h=10 → R=72.56 m, H=25.94 m, T=4.10 s.
- **Pendulum Lab Intro/Energy/Lab:** white scene, yellow ruler 0–90 cm, protractor, blue bob "1", Length 0.70 m (0.1–1), Mass 1.00 kg (0.1–1.5), Gravity "None–Lots" + Earth dropdown, Friction "None–Lots", 1/2-pendulum selector with a real second bob, Energy Graph panel (KE green / PE blue / E_therm orange / E_total black; heat accumulates only with friction), Lab gravity numeric 9.81 slider 0–25, Velocity/Acceleration arrows, Period Timer. Pendulum T(1 m, 9.8) = 2.01 s.
- **Three new sims (library 35 → 38):** Energy Skate Park (Intro/Measure/Graphs/Playground — U-track arc-length physics, skater leans and slides, Pie Chart/Speed/Path, Stick to Track, track shapes, Friction, Gravity, Mass 60 kg 5–100, 8 skaters: 6 people + Milo the cat + Bruno the dog, Measure V-track with 3 red control-point handles + purple Energy panel + probe, Graphs Energy vs Position, Playground starts empty with "Add Track"); Balancing Chemical Equations (Intro/Equations/Game — 6 reactions incl. Make Ammonia 1:3:2, Separate Water 2:2:1, Combust Methane 1:2:1:2, spinner coefficients, jiggling molecule clusters, atom counts, Game levels 1–3, 5 stars, Check, Timer Off, Score); Graphing Lines (Slope/Slope-Intercept/Point-Slope/Line Game — grid −10..10, points snap to integers, rise/run arrows, live formula, Save Line/Erase Lines, y=mx+b spinners, reference lines y=x / y=−x).
- **Architecture:** a small reactive model in original code — observable properties (`makeProp` with subscribe/notify), `ArjunaCalc` pure physics, reusable widget builders (`sliderRow`, `spinnerRow`, `radioRow`, `toggleRow`, `modeTiles`), each sim self-contained. No PhET code.
- Tests: 22/22 in the DOM-stub suite (`/tmp/test-phet-v7.js`) — physics, all 38 sims opening, projectile/pendulum screens, filter/sort/ribbon, Godot fallback. All files HTTP 200, wasm MIME correct.
- Honest limits: the Godot web export was still never executed in a real browser here (no usable headless browser in this environment); the 38 MB binaries cannot be committed with the text-only push tool, so hosted sites use the built-in 3D fallback until the export is hosted elsewhere. Library is 38 sims, not the full ~150-topic syllabus; Biology has no sims yet; Step-button pause-gating is wired for projectile/pendulum/skate park, other sims keep their own controls.

## v6 — Godot 3D Projectile Lab (2026-11-30)
- A real 3D Projectile Lab built with the **Godot game engine 4.7.2-stable** (https://github.com/godotengine/godot — the official editor binary is the engine built from that repo; nothing was compiled from source). Project source in `godot-lab/` (`project.godot`, `main.tscn`, `main.gd`, generated sound WAVs in `sounds/`).
- The lab: 3D cannon on a blue pedestal in a 3D scene (sky, sun, mountains, trees, clouds, distance markers, height ruler), low-poly 3D Kabir (orange helmet) who waves and jumps when you hit, a 3D target flag, dust particles on impact, confetti on a hit, synthesised sounds (boom, whoosh, thud, chime, click) with a mute toggle.
- Real Godot physics: the ball is a RigidBody3D launched with v = speed·(cos θ, sin θ) under the selected gravity (Earth 9.8 / Moon 1.62 / Mars 3.71 / Jupiter 24.79), collides with the ground and the target, bounces and rolls. Controls: angle, speed, launch height 0–20 m (pedestal rises), target distance, gravity presets, Fire, follow-ball camera.
- Physics verified headless (`godot --headless -- --autotest-h=N`): 25 m/s, 45°, g=9.8 — h=0 → measured R=63.64 m, H=15.80 m, T=3.62 s (textbook 63.78/15.94/3.61); h=10 → measured R=72.48 m, H=25.80 m, T=4.12 s (textbook 72.56/25.94/4.10); h=20 → measured R=79.55 m (textbook 79.77). Within 1% — the gap is the engine stepping physics 60×/s. Two real bugs were found and fixed while testing: the default physics area applies linear damp 0.1 (it silently shortened every shot), and the ball spawned overlapping the ground at h=0.
- Web export: single-threaded (no COOP/COEP headers needed), in `godot-lab-web/` (`index.html`, `index.js`, `index.wasm` ~38 MB, `index.pck`). It is wired into the site as a new card, "3D Projectile Lab (Godot)", which embeds it with a fallback to the 2D Projectile Motion sim. The service worker does NOT cache the export (too big for offline phones) — cache is now `arjuna-v6`.
- Honest limits: the web export was built and serves correctly (all files HTTP 200, correct wasm MIME), but it was **not executed in a browser in this environment** — no usable headless browser is available here (the bundled Chromium refuses to start outside its broker). The Godot project itself runs headless and its physics is verified above. The compiled export is binary, so it cannot be committed with the text-only GitHub push tool — the repo gets the Godot project source and the site wiring; the export itself needs building with the Godot editor or hosting elsewhere.
- Library is now **35 sims** (34 + the Godot 3D lab). Full syllabus is ~150 topics; the rest remain listed as planned, not built.

## v5 (2026-11-30)
- Projectile fixed: launch height slider 0–20 m + drag the cannon vertically, height ruler, gravity selector (Earth/Moon/Mars/Jupiter), draggable target, mass & air-drag controls. Physics now includes h: T=(u·sinθ+√((u·sinθ)²+2gh))/g, R=u·cosθ·T, Hmax=h+(u·sinθ)²/2g.
- Verified: u=25, 45°, g=9.8, h=0 → R=63.78 m, H=15.94 m, T=3.61 s; h=10 → R=72.56 m, H=25.94 m, T=4.10 s.
- 3D characters in code (low-poly canvas 3D, no Blender): Arjun, Priya, Kabir, Meera turn, wave and cheer on the home page; flat SVG crew remains in lite mode.
- Web Audio sound effects (synthesised, no files): cannon boom + whoosh, landing thud, win chime, clicks, slider ticks, pendulum tick, correct ding. Mute/volume toggle in the bottom bar.
- Library grew from 7 to 34 sims: + Kinematics, Laws of Motion, Work & Energy, Gravitation, Thermodynamics, Waves, Electrostatics, Magnetism, Mirrors, Spring SHM, Rotational Motion, AC, Mole Concept, Bohr Atom, Periodic Trends, Equilibrium, Kinetics, Electrochemistry, Alkanes, Trig Graphs, Complex Numbers, Matrices, Probability, Sequences, Derivatives, Integrals, Vectors.
- Coverage section on the home page honestly lists built vs planned topics. Full syllabus is ~150 topics; 34 are built in this pass.
