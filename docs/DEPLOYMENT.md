# Deployment

## Current deployment

- The working app runs as a Muse fullstack artifact (`arjuna-pcm-simulation`) in the owner's Muse workspace. Open it from the Muse sidebar / Library.
- No public link is shared by default. Share only on explicit request from the owner.

## Vercel

- Vercel is connected to the owner's Muse account and ready to use.
- A Vercel deployment is a future step, not yet done for this app: it needs a standalone export of the app (frontend + API + database) that the current Muse fullstack runtime does not produce as a git checkout.
- When that export exists, the Vercel steps are:
  1. Create a Vercel project from this repository.
  2. Set environment variables for the database and any AI assistant credentials (never commit keys).
  3. Deploy, check deployments and logs in Vercel, then set a custom domain / DNS if required.
  4. Do not expose API keys in frontend code.

## AI assistant

- The in-app assistant is grounded in the open simulation's equations and current values. It does not invent scientific facts.
- No external AI API key is committed here. If an external AI API is configured later, keep its key in server-side environment variables only.

## Testing

Verified 2026-11-29 in the live app:
- Profile saves and persists after reload
- Projectile calculations match analytical results
- Titration reaches pH 7 at 20.0 mL equivalence
- Quiz scoring, explanations and stored scores work
- AI assistant answers from the current simulation context
- No console errors in audit, no mobile overflow
