package com.lancher

import android.accessibilityservice.AccessibilityService
import android.app.Notification
import android.os.Build
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.view.accessibility.AccessibilityEvent
import org.json.JSONObject

/** Counts notifications per app for icon badges, and serves them to the long-press menu. */
class BadgeService : NotificationListenerService() {
  companion object {
    @Volatile var counts: Map<String, Int> = emptyMap()
    @Volatile var connected = false
    @Volatile var instance: BadgeService? = null

    fun json(): String {
      val o = JSONObject()
      counts.forEach { (k, v) -> o.put(k, v) }
      return o.toString()
    }
  }

  override fun onListenerConnected() {
    connected = true
    instance = this
    refresh()
    MediaHub.start(this)
    // Tells an open long-press menu to load again: access may have just been given.
    LancherEvents.emit("notifications", JSONObject().put("pkg", "*").toString())
  }

  override fun onListenerDisconnected() {
    connected = false
    instance = null
    counts = emptyMap()
    LancherEvents.emit("badges", json())
    MediaHub.stop()
  }

  override fun onNotificationPosted(sbn: StatusBarNotification?) = changed(sbn)

  override fun onNotificationRemoved(sbn: StatusBarNotification?) = changed(sbn)

  private fun changed(sbn: StatusBarNotification?) {
    refresh()
    sbn?.let { LancherEvents.emit("notifications", JSONObject().put("pkg", it.packageName).toString()) }
  }

  private fun refresh() {
    val active = try {
      activeNotifications ?: emptyArray()
    } catch (_: Exception) {
      emptyArray()
    }
    val map = HashMap<String, Int>()
    for (sbn in active) {
      val n = sbn.notification
      if (!sbn.isClearable) continue
      if ((n.flags and Notification.FLAG_GROUP_SUMMARY) != 0) continue
      val add = if (n.number > 0) n.number else 1
      map[sbn.packageName] = (map[sbn.packageName] ?: 0) + add
    }
    counts = map
    LancherEvents.emit("badges", json())
  }
}

/** Optional accessibility service used only for gesture actions (lock, shade, recents). */
class GestureService : AccessibilityService() {
  companion object {
    @Volatile var instance: GestureService? = null

    fun perform(action: String): Boolean {
      val s = instance ?: return false
      val code = when (action) {
        "lock" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) GLOBAL_ACTION_LOCK_SCREEN else return false
        "notifications" -> GLOBAL_ACTION_NOTIFICATIONS
        "quickSettings" -> GLOBAL_ACTION_QUICK_SETTINGS
        "recents" -> GLOBAL_ACTION_RECENTS
        "powerMenu" -> GLOBAL_ACTION_POWER_DIALOG
        "screenshot" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) GLOBAL_ACTION_TAKE_SCREENSHOT else return false
        "back" -> GLOBAL_ACTION_BACK
        else -> return false
      }
      return s.performGlobalAction(code)
    }
  }

  override fun onServiceConnected() {
    instance = this
  }

  override fun onDestroy() {
    instance = null
    super.onDestroy()
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {}

  override fun onInterrupt() {}
}
