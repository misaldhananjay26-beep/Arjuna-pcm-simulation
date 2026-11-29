# Architecture

## Product

- Name: Arjuna PCM Simulation
- Company: Arjuna Enterprises
- Tagline: Learn by Exploring
- Category: Interactive Science and Mathematics Learning Platform

## Runtime (as built)

- Muse fullstack web artifact, slug `arjuna-pcm-simulation`
- Server-side learner profile (name, class, exam target) — single-learner workspace, no multi-user password login
- Progress, bookmarks, quiz attempts, saved experiments and simulation parameters stored in the platform database, not only in the browser
- Light / dark themes, responsive mobile-first layout

## Simulation engine

- One reusable simulation-player structure: controls → model → results → graph → theory → experiment / challenge / quiz
- Analytical equations where possible; numerical methods where an analytical solution is not appropriate
- SI units throughout; invalid inputs are handled in-app; assumptions and limitations are stated per simulation
- Randomised experiments use reproducible seeds where practical and explain their statistical nature

## Data model (conceptual)

- LearnerProfile: name, classLevel, examTarget
- Simulation: id, title, subject, chapter, topic, classLevel, examRelevance, difficulty, description, objectives, equations, instructions, questions
- Progress: simulationId, openedAt, completed, challengeSolved
- QuizAttempt: quizId, score, answers, attemptedAt
- Bookmark: simulationId
- ExperimentRecord: simulationId, parameters, observations, conclusion, savedAt

## Adding a new simulation

1. Add a Simulation record with the fields above — unique id, subject, chapter, class, exam, difficulty.
2. Implement the governing equations first, with a worked test case (e.g. projectile at known u, θ, g).
3. Add controls, live results, and a graph where relevant.
4. Add theory, Experiment mode steps, a Challenge with a check against the actual result, and 3–5 verified practice questions.
5. Add the simulation to the library index and search — never link to a simulation that does not exist.
6. Verify on mobile width and in dark mode before publishing in Admin.

## Why this repo does not yet contain the full app source

The live app was built as a Muse hosted fullstack artifact. Its server and database live in that runtime, so there is no local git checkout to push verbatim. This repository is the project's home for documentation, catalogue and deployment notes, and for any standalone export produced later. Do not present these docs as the app source.
