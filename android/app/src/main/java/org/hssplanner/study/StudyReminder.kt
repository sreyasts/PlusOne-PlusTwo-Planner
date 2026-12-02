package org.hssplanner.study

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalTime
import java.time.ZonedDateTime

internal data class ReminderSettings(
    val enabled: Boolean = false,
    val time: LocalTime = LocalTime.of(18, 0),
    val days: Set<DayOfWeek> = DayOfWeek.entries.toSet(),
) {
    fun next(after: ZonedDateTime): ZonedDateTime? {
        if (!enabled || days.isEmpty()) return null
        return (0L..7L).asSequence()
            .map { after.toLocalDate().plusDays(it) }
            .filter { it.dayOfWeek in days }
            .map { it.atTime(time).atZone(after.zone) }
            .first { it.isAfter(after) }
    }
}

internal object StudyReminders {
    private const val channelId = "study_reminders"
    private const val reminderId = 701
    internal const val alarmAction = "org.hssplanner.study.REMINDER"

    private fun preferences(context: Context) =
        context.getSharedPreferences("reminders", Context.MODE_PRIVATE)

    fun load(context: Context): ReminderSettings {
        val prefs = preferences(context)
        val dayBits = prefs.getInt("days", 127)
        return ReminderSettings(
            prefs.getBoolean("enabled", false),
            LocalTime.ofSecondOfDay(prefs.getInt("time", 18 * 3600).toLong()),
            DayOfWeek.entries.filter { (dayBits and (1 shl (it.value - 1))) != 0 }.toSet(),
        )
    }

    fun save(context: Context, config: ReminderSettings) {
        preferences(context).edit().putBoolean("enabled", config.enabled)
            .putInt("time", config.time.toSecondOfDay())
            .putInt("days", config.days.sumOf { 1 shl (it.value - 1) }).apply()
        schedule(context)
    }

    fun canNotify(context: Context): Boolean {
        val manager = context.getSystemService(NotificationManager::class.java)
        return manager.areNotificationsEnabled() &&
            (Build.VERSION.SDK_INT < 33 ||
                context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) &&
            manager.getNotificationChannel(channelId)?.importance != NotificationManager.IMPORTANCE_NONE
    }

    fun refresh(context: Context) {
        if (preferences(context).getLong("scheduledAt", -1L) <= 0L || !canNotify(context)) schedule(context)
    }

    fun schedule(context: Context) {
        val alarm = context.getSystemService(AlarmManager::class.java)
        val fireAt = load(context).next(ZonedDateTime.now())
            ?.takeIf { canNotify(context) }?.toInstant()?.toEpochMilli()
        val intent = Intent(context, StudyReminderReceiver::class.java)
            .setAction(alarmAction)
            .putExtra("fireAt", fireAt ?: -1L)
        val pending = PendingIntent.getBroadcast(
            context, reminderId, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        alarm.cancel(pending)
        preferences(context).edit().putLong("scheduledAt", fireAt ?: -1L).apply()
        if (fireAt != null) alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, fireAt, pending)
    }

    fun deliver(context: Context, fireAt: Long) {
        if (fireAt <= 0 || preferences(context).getLong("scheduledAt", -1) != fireAt) return
        val now = ZonedDateTime.now()
        if (load(context).enabled && canNotify(context) &&
            Instant.ofEpochMilli(fireAt).atZone(now.zone).toLocalDate() == now.toLocalDate()) {
            val manager = context.getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(
                NotificationChannel(channelId, "Study reminders", NotificationManager.IMPORTANCE_DEFAULT)
            )
            val open = PendingIntent.getActivity(
                context, reminderId,
                Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val notification = Notification.Builder(context, channelId)
                .setSmallIcon(R.drawable.ic_study)
                .setContentTitle("Time for your study session")
                .setContentText("Open today’s next Computer Science step.")
                .setContentIntent(open)
                .setAutoCancel(true)
                .build()
            manager.notify(reminderId, notification)
        }
        schedule(context)
    }
}

class StudyReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == StudyReminders.alarmAction) {
            StudyReminders.deliver(context, intent.getLongExtra("fireAt", -1))
        } else {
            StudyReminders.schedule(context)
        }
    }
}
