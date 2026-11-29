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
