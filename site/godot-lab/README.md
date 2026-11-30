# Arjuna 3D Projectile Lab — Godot project

A real 3D Projectile Lab built with **Godot 4.7.2-stable**
(https://github.com/godotengine/godot — use the official editor binary;
do not build the engine from source).

## What is in it

- `project.godot` — Godot 4.7 project, GL Compatibility renderer (web).
- `main.tscn` + `main.gd` — the whole lab, built in code: 3D cannon on a
  blue pedestal, 3D field with sky/mountains/trees/clouds, distance markers
  and a height ruler, low-poly 3D Kabir (orange helmet) who waves and jumps
  on a hit, a 3D target flag, dust + confetti particles, synthesised sounds.
- `export_presets.cfg` — Web preset, **single-threaded** (`thread_support=false`),
  so the export runs without COOP/COEP headers on plain static hosting.
- `sounds/` — generated WAVs (boom, whoosh, thud, chime, click). They are
  binary, so they are not in the text-only GitHub push; regenerate them with
  `sounds/generate_sounds.py` (needs Python + numpy).

## Physics

The ball is a RigidBody3D launched from (0, h, 0) with
v = speed · (cos θ, sin θ) under the selected gravity (Earth 9.8 / Moon 1.62 /
Mars 3.71 / Jupiter 24.79). It collides with the ground and the target,
bounces (restitution 0.45) and rolls.

Verified headless (`godot --headless --path . res://main.tscn -- --autotest-h=N`),
25 m/s, 45°, g = 9.8:

| h | textbook R / H / T | measured R / H / T |
|---|--------------------|--------------------|
| 0 m | 63.78 m / 15.94 m / 3.61 s | 63.64 m / 15.80 m / 3.62 s |
| 10 m | 72.56 m / 25.94 m / 4.10 s | 72.48 m / 25.80 m / 4.12 s |
| 20 m | 79.77 m / 35.94 m / 4.51 s | 79.55 m / 35.80 m / 4.52 s |

Within 1% — the gap is the engine stepping physics 60×/s. Two real bugs were
found while testing: the default physics area applies linear damp 0.1 (it
silently shortens every shot — now set to 0), and the ball spawned overlapping
the ground at h=0 (the ground top is now at y=-0.5, the ball's centre plane
is y=0). The ball also needs `contact_monitor = true` for `body_entered` to
fire — without it, landings were only caught by the _process safety net and
could be missed between frames.

## Build the web export

1. Install Godot 4.7.2 editor + export templates (templates go in
   `~/.local/share/godot/export_templates/4.7.2.stable/`).
2. `godot --headless --path . --import`
3. `godot --headless --path . --export-release "Web"` — writes to
   `../godot-lab-web/index.html` (about 38 MB, mostly `index.wasm`).

The export is binary, so it cannot be committed through the text-only
GitHub push tool used for this repo — it is served from the site, not from
the repo. To put it on GitHub you need a normal git push (or Git LFS), or
host the export elsewhere and point the site's iframe at it.
