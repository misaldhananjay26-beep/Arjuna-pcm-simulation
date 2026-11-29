# Simulation catalogue — 20 shipped

Each simulation follows the same structure: title, subject and chapter, learning objectives, short theory, interactive workspace, parameter controls, numerical results, graphs, experiment instructions, observation table, conclusion, practice questions, reset, and save-progress.

## Physics

| ID | Simulation | Key equations / model |
|---|---|---|
| phy-projectile | Projectile Motion | R = u² sin2θ / g; H = u² sin²θ / 2g; T = 2u sinθ / g |
| phy-ohms-law | Ohm's Law Circuits | V = IR; P = VI; series / parallel |
| phy-pendulum | Simple Pendulum | T = 2π√(L/g), small-angle approximation stated in-app |
| phy-lens | Lens Ray Diagrams | 1/f = 1/v − 1/u, magnification m = v/u |
| phy-shm | Simple Harmonic Motion | x = A cos(ωt + φ), ω = √(k/m) |
| phy-radioactive-decay | Radioactive Decay | N = N₀ e^(−λt); t½ = ln 2 / λ |

## Chemistry

| ID | Simulation | Key equations / model |
|---|---|---|
| chem-ph | pH Explorer | pH = −log₁₀[H⁺]; pOH = 14 − pH at 25 °C |
| chem-titration | Acid–Base Titration Lab | Equivalence when moles acid = moles base; default 25 mL acid, 0.100 M NaOH, equivalence 20.0 mL, pH 7 |
| chem-gas-laws | Gas Laws | PV = nRT; Boyle, Charles, combined |
| chem-bohr | Bohr Atom | En = −13.6 / n² eV for hydrogen |
| chem-equilibrium | Le Chatelier Equilibrium | Reaction quotient Q compared with Kc; equilibrium re-solved from scaled feeds |
| chem-dilution | Dilution Lab | C₁V₁ = C₂V₂ |
| chem-arrhenius | Arrhenius Kinetics | k = A e^(−Ea/RT); ln k vs 1/T |
| chem-periodic-table | Periodic Table Explorer | 118 elements, groups, periods, trends |

## Mathematics

| ID | Simulation | Key model |
|---|---|---|
| math-quadratic | Quadratic Explorer | y = ax² + bx + c; discriminant b² − 4ac; roots and vertex |
| math-unit-circle | Unit Circle | sin, cos, tan from angle θ |
| math-derivative | Derivative Explorer | f′(x) as limit of secant slope; tangent line |
| math-integral | Integral Explorer | Definite integral as area under curve, numerical integration |
| math-vectors | Vectors | Dot product a·b = |a||b| cosθ; cross product magnitude |
| math-binomial | Binomial Probability Lab | P(X=k) = C(n,k) p^k (1−p)^(n−k); seeded simulation vs theory |

## Coverage note

The original brief named ~150 topics across mechanics, electromagnetism, optics, thermodynamics, modern physics, physical / organic / inorganic chemistry, algebra, geometry, trigonometry, calculus, vectors and probability. This build ships the 20 above in depth. The app's library carries a coverage note naming the unbuilt areas. Do not add a topic to this catalogue until its simulation is implemented and its calculations are tested.
