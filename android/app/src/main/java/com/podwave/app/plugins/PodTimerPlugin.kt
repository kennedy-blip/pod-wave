package com.podwave.app.plugins

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.app.NotificationCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlin.math.pow

@CapacitorPlugin(name = "PodTimer")
class PodTimerPlugin : Plugin() {

    companion object {
        private const val CHANNEL_ID = "podwave_sleep_timer"
        private const val NOTIF_ID = 5702
        private const val ACTION_TIMER_FIRED = "com.podwave.app.SLEEP_TIMER_FIRED"
    }

    private val handler = Handler(Looper.getMainLooper())
    private var fadeRunnable: Runnable? = null

    private val timerReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == ACTION_TIMER_FIRED) {
                showEndNotification()
                notifyListeners("sleepTimerFired", JSObject().put("firedAt", System.currentTimeMillis()))
            }
        }
    }

    override fun load() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "POD-WAVE Sleep Timer", NotificationManager.IMPORTANCE_DEFAULT)
            )
        }
        val filter = IntentFilter(ACTION_TIMER_FIRED)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            context.registerReceiver(timerReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            context.registerReceiver(timerReceiver, filter)
        }
    }

    override fun handleOnDestroy() {
        cancelFadeInternal()
        runCatching { context.unregisterReceiver(timerReceiver) }
        super.handleOnDestroy()
    }

    private fun timerPendingIntent(): PendingIntent {
        val intent = Intent(ACTION_TIMER_FIRED).setPackage(context.packageName)
        return PendingIntent.getBroadcast(
            context,
            5702,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    @PluginMethod
    fun scheduleTimer(call: PluginCall) {
        val atMillis = call.getLong("atMillis") ?: run {
            call.reject("atMillis required")
            return
        }
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pi = timerPendingIntent()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, pi)
        } else {
            am.setExact(AlarmManager.RTC_WAKEUP, atMillis, pi)
        }
        call.resolve(JSObject().put("scheduledAt", atMillis))
    }

    @PluginMethod
    fun cancelTimer(call: PluginCall) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        am.cancel(timerPendingIntent())
        cancelFadeInternal()
        call.resolve()
    }

    @PluginMethod
    fun setFade(call: PluginCall) {
        val durationMs = (call.getLong("durationMs") ?: 10_000L).coerceAtLeast(500L)
        cancelFadeInternal()
        val steps = 20
        val stepMs = durationMs / steps
        var tick = 0
        fadeRunnable = object : Runnable {
            override fun run() {
                tick++
                val frac = 1.0 - (tick.toDouble() / steps)
                val vol = frac.coerceAtLeast(0.0).pow(2.0).coerceAtLeast(0.05)
                notifyListeners("sleepFadeTick", JSObject().put("volume", vol).put("step", tick))
                if (tick < steps) {
                    handler.postDelayed(this, stepMs)
                }
            }
        }
        handler.post(fadeRunnable!!)
        call.resolve()
    }

    private fun cancelFadeInternal() {
        fadeRunnable?.let { handler.removeCallbacks(it) }
        fadeRunnable = null
    }

    private fun showEndNotification() {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val notif = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("POD-WAVE Sleep Timer")
            .setContentText("Playback paused.")
            .setAutoCancel(true)
            .build()
        nm.notify(NOTIF_ID, notif)
    }
}
