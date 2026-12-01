# Arjuna — Mobile Assistant (Android starter source)

**Made by Dhananjay Misal · Arjuna Enterprises**

A real Android app named **Arjuna** — the mobile version of JARVIS.
Voice-first, Hindi / Marathi / English, with the phone controls the user
asked for on 2026-12-01: open any app, check mail and summarise it,
torch on/off, Google search / research, UPI pay, and mobile-data on/off.

## Honest status — read this first

- **This is source code, NOT a finished APK.** It was written on
  2026-12-01 in a Linux workspace that has **no Java, no Android SDK,
  no Gradle** (checked: `java` not found, `ANDROID_HOME` empty).
  It has **not been compiled here**, so do not treat it as tested.
- **The route to a real APK is GitHub Actions**, not a local build:
  push this source to a repo, the workflow in
  `.github/workflows/android-build.yml` installs JDK 17 + Android SDK,
  runs `./gradlew assembleDebug`, and uploads `app-debug.apk` as a
  build artifact to download and install on a phone. That Actions run
  is the first real compile test.
- The assistant's two messages on 2026-12-01 (11:42:42 UTC promising
  an APK build in progress, 11:42:56 UTC saying no APK would be sent)
  contradicted each other. This project is the correction: no APK
  exists yet, and this is the concrete, checkable path to one.

## What each requested feature really does on Android

| User asked | What the app does | Honest limit |
|---|---|---|
| Open any app | Lists installed launchable apps, launches by voice name via `PackageManager.getLaunchIntentForPackage` | Only apps already installed on the phone |
| Check mail, tell summary | Gmail sign-in inside the app (OAuth), then reads unread mail and summarises | **Needs the user to sign in to Google in the app.** No mail is read without that. User declined Gmail connection at onboarding on 2026-11-29, so this stays opt-in and off until he signs in. The mail code in v0.1 is a placeholder that opens the sign-in flow — it does not fake mail. |
| Torch on / off | `CameraManager.setTorchMode` | Real, works on most phones |
| Google search / research anything | Voice query → Google search intent, plus in-app WebView fetch + short summary | Summary needs internet; scraping respects robots.txt, as in Windows JARVIS |
| Pay | UPI intent (`upi://pay?pa=…&am=…`) opening GPay / PhonePe / Paytm | **The app never pays by itself.** It opens the payment app with payee + amount filled in; the user confirms and enters their UPI PIN there. |
| Data on / off | Opens the mobile-data / internet settings panel in one tap | **Android 10+ does not let a normal app toggle mobile data directly.** Any app claiming to do it silently is misleading. This app opens the panel and explains it. |
| Voice, Hindi / Marathi / English | Android `SpeechRecognizer` + `TextToSpeech`, language picked from the spoken query | Needs internet for best recognition on most phones; offline packs vary by device |
| Wi-Fi / Bluetooth / brightness / volume | System settings panels + `AudioManager` / brightness where the OS allows | Some toggles are settings-panel only on modern Android, same reason as data |

## Files

- `app/src/main/AndroidManifest.xml` — permissions (camera/flashlight, internet, record audio, query installed apps, NFC/UPI via intent only — no payment permission claimed)
- `app/src/main/java/com/arjunaenterprises/arjuna/MainActivity.kt` — voice command parser + torch, open-app, search, UPI, data-panel handlers
- `app/build.gradle.kts`, `build.gradle.kts`, `settings.gradle.kts`, `gradle.properties` — standard Gradle 8 / AGP 8 project, minSdk 26, targetSdk 34
- `.github/workflows/android-build.yml` — builds debug APK on every push to main, uploads it as an artifact

## Next step (needs the user's go-ahead)

1. User says **"push Arjuna mobile"** and approves the GitHub write.
2. Push this source to a new repo (or to `Arjuna-pcm-simulation` under `mobile/` — new repo is cleaner).
3. Watch the first Actions run. If it goes green, download `app-debug.apk` from the run's Artifacts and install it on the phone (allow "Install unknown apps" for the browser once).
4. If the Actions build fails, fix the exact Gradle error it reports — do not claim the APK works until that run is green and the APK installs.

## What is NOT in v0.1

- No background wake-word listening (Android battery rules make always-on listening unreliable without a foreground service; add it only after v0.1 installs).
- No mail summary until Google sign-in is completed in the app.
- No auto-payment, no silent data toggle, no fake demo data.
