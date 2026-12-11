package com.lancher

import android.Manifest
import android.app.AlarmManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.AlarmClock
import android.provider.CalendarContract
import androidx.core.content.ContextCompat
import org.json.JSONObject

/**
 * The next alarm and the next calendar reminder. Calendars register their reminders with Android
 * as "alarm clocks" too, so the two are told apart by which app set them.
 */
object Upcoming {
  fun addTo(ctx: Context, o: JSONObject) {
    val next = ctx.getSystemService(AlarmManager::class.java).nextAlarmClock
    val setter = next?.showIntent?.creatorPackage
    if (next != null && (setter == null || isClock(ctx, setter))) o.put("nextAlarm", next.triggerTime)

    val allowed = ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_CALENDAR) ==
        PackageManager.PERMISSION_GRANTED
    o.put("calendar", allowed)
    val reminder = when {
      allowed -> nextReminder(ctx)
      // Without the permission only the time is known, and only while it is the next thing due.
      next != null && setter != null && setter == calendarProvider(ctx) ->
          JSONObject().put("at", next.triggerTime)
      else -> null
    }
    if (reminder != null) o.put("nextReminder", reminder)
  }

  private fun isClock(ctx: Context, pkg: String): Boolean {
    val name = pkg.lowercase()
    if ("clock" in name || "alarm" in name) return true
    return ctx.packageManager
        .queryIntentActivities(Intent(AlarmClock.ACTION_SHOW_ALARMS), 0)
        .any { it.activityInfo.packageName == pkg }
  }

  private fun calendarProvider(ctx: Context): String? =
      ctx.packageManager.resolveContentProvider(CalendarContract.AUTHORITY, 0)?.packageName

  private fun nextReminder(ctx: Context): JSONObject? =
      try {
        ctx.contentResolver.query(
            CalendarContract.CalendarAlerts.CONTENT_URI,
            arrayOf(
                CalendarContract.CalendarAlerts.ALARM_TIME,
                CalendarContract.CalendarAlerts.EVENT_ID,
                CalendarContract.CalendarAlerts.BEGIN,
                CalendarContract.CalendarAlerts.END),
            "${CalendarContract.CalendarAlerts.ALARM_TIME} > ?",
            arrayOf(System.currentTimeMillis().toString()),
            "${CalendarContract.CalendarAlerts.ALARM_TIME} ASC")?.use { c ->
          if (!c.moveToFirst()) null
          else JSONObject()
              .put("at", c.getLong(0))
              .put("eventId", c.getLong(1))
              .put("begin", c.getLong(2))
              .put("end", c.getLong(3))
        }
      } catch (_: Exception) {
        null
      }
}
