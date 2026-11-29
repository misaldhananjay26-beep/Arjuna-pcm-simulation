# Arjuna PCM Simulation

**Arjuna PCM Simulation** — Interactive Science and Mathematics Learning Platform
by **Arjuna Enterprises** — *Learn by Exploring*

For Class 9–12 students, and JEE Main / JEE Advanced / MHT CET aspirants, and teachers who want to demonstrate concepts live.

## What this is

A working interactive learning platform with:

- Personalised learning dashboard
- Physics, Chemistry and Mathematics simulation labs
- Simulation library with search and filters (subject, class, exam, difficulty)
- Virtual laboratory
- Practice and quizzes — 7 quiz banks, 57 questions, with worked explanations and stored scores
- My Learning / progress tracking, bookmarks, saved experiments
- AI learning assistant (English and Marathi) that sees the open simulation's equations and current values
- Light and dark themes
- Admin view — publish / unpublish content, reports only real recorded activity

## The live app

The working app runs as a Muse fullstack artifact named **Arjuna PCM Simulation** in the owner's Muse workspace. This repository holds the product documentation, simulation catalogue, architecture and deployment notes for that app. It does not yet contain a standalone export of the fullstack app source — see `docs/ARCHITECTURE.md` for why, and what is needed to produce one.

## Simulations shipped — 20

### Physics (6)
1. Projectile Motion — `R = u² sin2θ / g`, `H = u² sin²θ / 2g`, `T = 2u sinθ / g`
2. Ohm's Law Circuits — `V = IR`, `P = VI`
3. Simple Pendulum — `T = 2π√(L/g)`
4. Lens Ray Diagrams — `1/f = 1/v − 1/u`
5. Simple Harmonic Motion — springs and oscillations
6. Radioactive Decay — `N = N₀ e^(−λt)`, half-life

### Chemistry (8)
1. pH Explorer — `pH = −log₁₀[H⁺]`
2. Acid–Base Titration Lab — burette, equivalence at 20.0 mL of 0.100 M NaOH for the default 25 mL acid sample, pH 7 at equivalence
3. Gas Laws — Boyle, Charles, combined, ideal gas
4. Bohr Atom
5. Le Chatelier Equilibrium — solved from Kc, Q = Kc check
6. Dilution Lab — `C₁V₁ = C₂V₂`
7. Arrhenius Kinetics — `k = A e^(−Ea/RT)`
8. Periodic Table Explorer — all 118 elements

### Mathematics (6)
1. Quadratic Explorer — roots, vertex, discriminant
2. Unit Circle — sine, cosine, tangent
3. Derivative Explorer
4. Integral Explorer — area under curves
5. Vectors — dot and cross products, projection
6. Binomial Probability Lab — seeded simulation vs theory

Every simulation has live sliders, real governing-equation calculations, graphs, theory, guided Experiment mode, Challenge mode with feedback from the actual result, practice questions, and auto-saved parameters.

Verified examples:
- Projectile, u = 25 m/s, θ = 45°, g = 9.8: R = 63.78 m, H = 15.94 m, T = 3.61 s
- Titration: 4 × 5 mL of 0.100 M NaOH reaches pH 7, equivalence 20.0 mL

## Honest scope limits

- The library ships **20 deep simulations**, not the full ~150-topic syllabus named in the original brief. Unbuilt topics are named in the app's library coverage note, never listed as dead links.
- Accounts are a **single-learner server-side profile** (name, class, exam target) with progress stored in the platform database. There is no multi-user password login in this workspace build.

## Repository layout

- `README.md` — this file
- `docs/SIMULATIONS.md` — full simulation catalogue with equations
- `docs/ARCHITECTURE.md` — architecture, data model, simulation engine
- `docs/DEPLOYMENT.md` — deployment notes, including Vercel

## Status

- Live app: built and verified 2026-11-29
- GitHub: `misaldhananjay26-beep/Arjuna-pcm-simulation` (public)
- Previous repo with a typo, `Arjuna-pcm-stimulation-`, is superseded by this one and is empty.
