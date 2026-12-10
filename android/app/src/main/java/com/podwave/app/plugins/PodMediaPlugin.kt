package com.podwave.app.plugins

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.media.app.NotificationCompat.MediaStyle
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "PodMedia")
class PodMediaPlugin : Plugin(), AudioManager.OnAudioFocusChangeListener {

    companion object {
        private const val CHANNEL_ID = "podwave_playback"
        private const val NOTIF_ID = 5701
        private const val ACTION_PLAY_PAUSE = "com.podwave.app.ACTION_PLAY_PAUSE"
        private const val ACTION_SKIP_BACK = "com.podwave.app.ACTION_SKIP_BACK"
        private const val ACTION_SKIP_FWD = "com.podwave.app.ACTION_SKIP_FWD"
    }

    private lateinit var audioManager: AudioManager
    private var focusRequest: AudioFocusRequest? = null

    private val noisyReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY) {
                notifyListeners("mediaAction", JSObject().put("action", "pause"))
            }
        }
    }

    private val actionReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                ACTION_PLAY_PAUSE -> notifyListeners("mediaAction", JSObject().put("action", "toggle"))
                ACTION_SKIP_BACK -> notifyListeners("mediaAction", JSObject().put("action", "skipBack15"))
                ACTION_SKIP_FWD -> notifyListeners("mediaAction", JSObject().put("action", "skipFwd30"))
            }
        }
    }

    override fun load() {
        audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        ensureChannel()
        context.registerReceiver(noisyReceiver, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY))
        val filter = IntentFilter().apply {
            addAction(ACTION_PLAY_PAUSE)
            addAction(ACTION_SKIP_BACK)
            addAction(ACTION_SKIP_FWD)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            context.registerReceiver(actionReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            context.registerReceiver(actionReceiver, filter)
        }
    }

    override fun handleOnDestroy() {
        runCatching { context.unregisterReceiver(noisyReceiver) }
        runCatching { context.unregisterReceiver(actionReceiver) }
        super.handleOnDestroy()
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val ch = NotificationChannel(CHANNEL_ID, "POD-WAVE Playback", NotificationManager.IMPORTANCE_LOW)
            nm.createNotificationChannel(ch)
        }
    }

    private fun actionPendingIntent(action: String, code: Int): PendingIntent {
        val intent = Intent(action).setPackage(context.packageName)
        return PendingIntent.getBroadcast(
            context,
            code,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    @PluginMethod
    fun showNotification(call: PluginCall) {
        val state = call.getString("state", "paused") ?: "paused"
        val title = call.getString("title", "POD-WAVE") ?: "POD-WAVE"
        val artist = call.getString("artist", "Podcast") ?: "Podcast"
        val isPlaying = state == "playing"

        val notif = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(title)
            .setContentText(artist)
            .setOngoing(isPlaying)
            .setOnlyAlertOnce(true)
            .addAction(android.R.drawable.ic_media_rew, "-15s", actionPendingIntent(ACTION_SKIP_BACK, 1))
            .addAction(
                if (isPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play,
                if (isPlaying) "Pause" else "Play",
                actionPendingIntent(ACTION_PLAY_PAUSE, 2)
            )
            .addAction(android.R.drawable.ic_media_ff, "+30s", actionPendingIntent(ACTION_SKIP_FWD, 3))
            .setStyle(MediaStyle().setShowActionsInCompactView(0, 1, 2))
            .build()

        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIF_ID, notif)
        call.resolve()
    }

    @PluginMethod
    fun requestFocus(call: PluginCall) {
        val granted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                )
                .setOnAudioFocusChangeListener(this)
                .build()
            focusRequest = req
            audioManager.requestAudioFocus(req) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
        } else {
            @Suppress("DEPRECATION")
            audioManager.requestAudioFocus(this, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN) ==
                AudioManager.AUDIOFOCUS_REQUEST_GRANTED
        }
        call.resolve(JSObject().put("granted", granted))
    }

    @PluginMethod
    fun abandonFocus(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            focusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
        } else {
            @Suppress("DEPRECATION")
            audioManager.abandonAudioFocus(this)
        }
        call.resolve()
    }

    override fun onAudioFocusChange(focusChange: Int) {
        when (focusChange) {
            AudioManager.AUDIOFOCUS_LOSS -> notifyListeners("mediaAction", JSObject().put("action", "pause"))
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> notifyListeners("mediaAction", JSObject().put("action", "pause"))
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> notifyListeners("mediaAction", JSObject().put("action", "duck"))
            AudioManager.AUDIOFOCUS_GAIN -> notifyListeners("mediaAction", JSObject().put("action", "unduck"))
        }
    }
}
