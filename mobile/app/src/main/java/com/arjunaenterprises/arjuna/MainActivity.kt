package com.arjunaenterprises.arjuna

import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.camera2.CameraManager
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import java.util.Locale

/**
 * Arjuna mobile assistant — v0.1 starter.
 * Made by Dhananjay Misal.
 *
 * NOT compiled in this workspace (no JDK / Android SDK here).
 * First real compile test is the GitHub Actions build.
 *
 * Honest limits, kept in the code on purpose:
 * - Mobile data: Android 10+ blocks a normal app from toggling it.
 *   openDataSettings() opens the settings panel instead of pretending.
 * - UPI pay: builds a upi://pay intent and hands it to GPay/PhonePe/
 *   Paytm. The user confirms and enters their PIN in that app.
 *   Arjuna never pays by itself.
 * - Mail: no mail is read until the user signs in to Google in the
 *   app. checkMail() is a placeholder that says so out loud.
 */
class MainActivity : AppCompatActivity(), TextToSpeech.OnInitListener {

    private lateinit var tts: TextToSpeech
    private lateinit var statusText: TextView
    private lateinit var commandInput: EditText
    private var torchOn = false

    private val voiceLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val matches = result.data
            ?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
        val heard = matches?.firstOrNull().orEmpty()
        if (heard.isNotBlank()) {
            commandInput.setText(heard)
            handleCommand(heard)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        tts = TextToSpeech(this, this)

        statusText = findViewById(R.id.statusText)
        commandInput = findViewById(R.id.commandInput)
        findViewById<TextView>(R.id.creditText).text =
            "Arjuna • Made by Dhananjay Misal"

        findViewById<Button>(R.id.voiceButton).setOnClickListener { listen() }
        findViewById<Button>(R.id.goButton).setOnClickListener {
            handleCommand(commandInput.text.toString())
        }
        findViewById<Button>(R.id.torchButton).setOnClickListener { toggleTorch() }
        findViewById<Button>(R.id.mailButton).setOnClickListener { checkMail() }
        findViewById<Button>(R.id.dataButton).setOnClickListener { openDataSettings() }
    }

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            tts.language = Locale("en", "IN")
        }
    }

    private fun speak(text: String) {
        statusText.text = text
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "aruna-utterance")
    }

    private fun listen() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            speak("Voice recognition is not available on this phone.")
            return
        }
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN")
            putExtra(RecognizerIntent.EXTRA_PROMPT, "Arjuna is listening…")
        }
        voiceLauncher.launch(intent)
    }

    /** Simple command router — voice or typed. Extend, don't fake. */
    fun handleCommand(raw: String) {
        val cmd = raw.trim().lowercase(Locale.ROOT)
        when {
            cmd.isBlank() -> speak("Say something, I am listening.")
            "torch on" in cmd || "flashlight on" in cmd -> setTorch(true)
            "torch off" in cmd || "flashlight off" in cmd -> setTorch(false)
            cmd.startsWith("open ") -> openApp(cmd.removePrefix("open ").trim())
            cmd.startsWith("search ") || cmd.startsWith("google ") ->
                googleSearch(cmd.removePrefix("search ").removePrefix("google ").trim())
            cmd.startsWith("pay ") -> speak(
                "Tell me the payee and amount in the Pay screen — " +
                "I will open your UPI app, and you confirm the payment there."
            )
            "check mail" in cmd || "mail summary" in cmd -> checkMail()
            "data on" in cmd || "data off" in cmd -> openDataSettings()
            else -> googleSearch(raw.trim())
        }
    }

    private fun setTorch(on: Boolean) {
        try {
            val manager = getSystemService(CAMERA_SERVICE) as CameraManager
            val cameraId = manager.cameraIdList.firstOrNull() ?: run {
                speak("No camera flash found on this phone."); return
            }
            manager.setTorchMode(cameraId, on)
            torchOn = on
            speak(if (on) "Torch on." else "Torch off.")
        } catch (e: Exception) {
            speak("I could not change the torch: ${e.message}")
        }
    }

    private fun toggleTorch() = setTorch(!torchOn)

    private fun openApp(name: String) {
        val pm: PackageManager = packageManager
        val info = pm.getInstalledApplications(PackageManager.GET_META_DATA)
            .firstOrNull {
                pm.getApplicationLabel(it).toString()
                    .lowercase(Locale.ROOT).contains(name)
            }
        val intent = info?.let { pm.getLaunchIntentForPackage(it.packageName) }
        if (intent != null) {
            startActivity(intent)
            speak("Opening $name.")
        } else {
            speak("I could not find an app called $name on this phone.")
        }
    }

    private fun googleSearch(query: String) {
        if (query.isBlank()) { speak("What should I search for?"); return }
        val intent = Intent(Intent.ACTION_VIEW,
            Uri.parse("https://www.google.com/search?q=" + Uri.encode(query)))
        startActivity(intent)
        speak("Searching Google for $query.")
    }

    /** UPI pay — opens the payment app; user confirms + enters PIN there. */
    fun payViaUpi(payeeAddress: String, payeeName: String, amount: String) {
        val uri = Uri.parse(
            "upi://pay?pa=${Uri.encode(payeeAddress)}" +
            "&pn=${Uri.encode(payeeName)}&am=${Uri.encode(amount)}&cu=INR"
        )
        val intent = Intent(Intent.ACTION_VIEW, uri)
        if (intent.resolveActivity(packageManager) != null) {
            startActivity(intent)
            speak("Opening your UPI app to pay $amount to $payeeName. Please confirm it there.")
        } else {
            Toast.makeText(this, "No UPI app found on this phone.", Toast.LENGTH_LONG).show()
            speak("No UPI app is installed on this phone.")
        }
    }

    private fun openDataSettings() {
        // Android 10+ : a normal app cannot toggle mobile data directly.
        startActivity(Intent(Settings.ACTION_DATA_ROAMING_SETTINGS))
        speak(
            "Android does not let me switch mobile data directly, " +
            "so I opened the data settings for you — one tap there turns it on or off."
        )
    }

    private fun checkMail() {
        // Placeholder on purpose: no mail is read until Google sign-in
        // is wired in the app. Never show fake mail.
        speak(
            "Mail summary needs you to sign in to Google inside this app first. " +
            "Once you do, I will read your unread mail and summarise it."
        )
        Toast.makeText(
            this,
            "Google sign-in for mail is not wired up yet — see README.",
            Toast.LENGTH_LONG
        ).show()
    }

    override fun onDestroy() {
        tts.shutdown()
        super.onDestroy()
    }
}
