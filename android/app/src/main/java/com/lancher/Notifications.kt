package com.lancher

import android.app.ActivityOptions
import android.app.Notification
import android.app.PendingIntent
import android.app.RemoteInput
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.drawable.Icon
import android.os.Build
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.os.BundleCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Reads one app's notifications for the long-press menu, grouped the way the app grouped them
 * (one card per chat for messaging apps), and acts on them: reply, mark as read, open, dismiss.
 * Everything goes through the notification listener that also counts badges.
 */
object NotificationHub {
  private const val AVATAR = 112
  private const val MAX_MESSAGES = 12

  private fun service(): BadgeService? = BadgeService.instance

  private fun active(): Array<StatusBarNotification> =
      try {
        service()?.activeNotifications ?: emptyArray()
      } catch (_: Exception) {
        emptyArray()
      }

  private fun find(key: String): StatusBarNotification? = active().firstOrNull { it.key == key }

  private fun isSummary(sbn: StatusBarNotification) =
      (sbn.notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0

  /** Asks Android to reconnect the listener when access is on but it is not running. */
  fun reconnect(ctx: Context) {
    if (service() != null || Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return
    try {
      NotificationListenerService.requestRebind(ComponentName(ctx, BadgeService::class.java))
    } catch (_: Exception) {}
  }

  fun forPackage(ctx: Context, pkg: String): JSONObject {
    val out = JSONObject().put("connected", service() != null)
    val mine = active().filter { it.packageName == pkg }
    // A group summary ("3 new messages") only repeats its children; keep it only when alone.
    val withChildren = mine.filter { !isSummary(it) }.map { it.groupKey }.toSet()
    val shown = mine
        .filter { !(isSummary(it) && it.groupKey in withChildren) }
        .sortedWith(compareBy<StatusBarNotification> { !it.isClearable }.thenByDescending { it.notification.`when`.takeIf { w -> w > 0 } ?: it.postTime })
    val items = JSONArray()
    val dir = File(ctx.cacheDir, "notif").apply { mkdirs() }
    prune(dir)
    for (sbn in shown) {
      try {
        val item = describe(ctx, sbn, dir) ?: continue
        items.put(item)
      } catch (_: Exception) {}
    }
    return out.put("items", items)
  }

  private fun describe(ctx: Context, sbn: StatusBarNotification, dir: File): JSONObject? {
    val n = sbn.notification
    val ex = n.extras ?: Bundle()
    val style = try {
      NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(n)
    } catch (_: Exception) {
      null
    }
    val title = (style?.conversationTitle ?: ex.getCharSequence(Notification.EXTRA_TITLE_BIG)
        ?: ex.getCharSequence(Notification.EXTRA_TITLE))?.toString()?.trim().orEmpty()
    val text = (ex.getCharSequence(Notification.EXTRA_BIG_TEXT)
        ?: ex.getCharSequence(Notification.EXTRA_TEXT))?.toString()?.trim().orEmpty()

    val messages = JSONArray()
    if (style != null) {
      val me = style.user
      val all = (style.historicMessages + style.messages).takeLast(MAX_MESSAGES)
      for (m in all) {
        val person = m.person
        val mine = person == null || (me.key != null && person.key == me.key) ||
            (person.key == null && me.name != null && person.name?.toString() == me.name.toString())
        val body = m.text?.toString()?.trim().takeUnless { it.isNullOrEmpty() }
            ?: when {
              m.dataMimeType?.startsWith("image/") == true -> "📷 Photo"
              m.dataMimeType?.startsWith("video/") == true -> "🎥 Video"
              m.dataMimeType?.startsWith("audio/") == true -> "🎤 Voice message"
              else -> continue
            }
        messages.put(JSONObject()
            .put("sender", if (mine) "You" else person?.name?.toString().orEmpty())
            .put("text", body)
            .put("time", m.timestamp)
            .put("me", mine))
      }
    }
    val lines = JSONArray()
    if (messages.length() == 0) {
      ex.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)?.takeLast(8)?.forEach {
        if (!it.isNullOrBlank()) lines.put(it.toString().trim())
      }
    }
    if (title.isEmpty() && text.isEmpty() && messages.length() == 0 && lines.length() == 0) return null

    val actions = JSONArray()
    n.actions?.forEachIndexed { i, a ->
      if (a?.actionIntent == null) return@forEachIndexed
      val inputs = a.remoteInputs ?: emptyArray()
      val reply = inputs.any { it.allowFreeFormInput }
      val semantic = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) a.semanticAction else 0
      val choices = JSONArray()
      inputs.flatMap { it.choices?.toList() ?: emptyList() }.take(5).forEach { choices.put(it.toString()) }
      val label = a.title?.toString()?.trim().orEmpty()
      if (label.isEmpty() && !reply) return@forEachIndexed
      actions.put(JSONObject()
          .put("index", i)
          .put("title", label.ifEmpty { "Reply" })
          .put("reply", reply)
          .put("choices", choices)
          .put("kind", when (semantic) {
            Notification.Action.SEMANTIC_ACTION_REPLY -> "reply"
            Notification.Action.SEMANTIC_ACTION_MARK_AS_READ -> "markRead"
            Notification.Action.SEMANTIC_ACTION_DELETE -> "delete"
            Notification.Action.SEMANTIC_ACTION_CALL -> "call"
            else -> if (reply) "reply" else "other"
          }))
    }

    val o = JSONObject()
        .put("key", sbn.key)
        .put("time", n.`when`.takeIf { it > 0 } ?: sbn.postTime)
        .put("title", title)
        .put("text", text)
        .put("subText", ex.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString().orEmpty())
        .put("group", style?.isGroupConversation == true)
        .put("clearable", sbn.isClearable)
        .put("canOpen", n.contentIntent != null)
        .put("messages", messages)
        .put("lines", lines)
        .put("actions", actions)
    avatar(ctx, sbn, dir)?.let { o.put("avatar", it) }
    return o
  }

  /** The chat's picture (contact photo or group icon), saved small for the menu. */
  @Suppress("DEPRECATION") // EXTRA_LARGE_ICON: the older way apps attach the picture
  private fun avatar(ctx: Context, sbn: StatusBarNotification, dir: File): String? {
    val f = File(dir, "${IconFactory.hash(sbn.key, sbn.postTime)}.png")
    if (f.exists()) return "file://" + f.absolutePath
    val n = sbn.notification
    val bmp: Bitmap? = try {
      val icon: Icon? = n.getLargeIcon()
      icon?.loadDrawable(ctx)?.let { IconFactory.toBitmap(it) }
          ?: n.extras?.let { BundleCompat.getParcelable(it, Notification.EXTRA_LARGE_ICON, Bitmap::class.java) }
    } catch (_: Exception) {
      null
    }
    if (bmp == null || bmp.width < 8 || bmp.height < 8) return null
    return try {
      IconFactory.save(IconFactory.fromPicture(bmp, "circle", AVATAR), f)
      "file://" + f.absolutePath
    } catch (_: Exception) {
      null
    }
  }

  private fun prune(dir: File) {
    val old = System.currentTimeMillis() - 24 * 60 * 60 * 1000L
    dir.listFiles()?.forEach { if (it.lastModified() < old) it.delete() }
  }

  /** Lets a chat screen opened from the menu start even though the app that made it is in the background. */
  private fun launchOptions(pi: PendingIntent): Bundle? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE || !pi.isActivity) return null
    val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.BAKLAVA) {
      ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOW_IF_VISIBLE
    } else {
      @Suppress("DEPRECATION")
      ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED
    }
    return ActivityOptions.makeBasic().setPendingIntentBackgroundActivityStartMode(mode).toBundle()
  }

  private fun send(ctx: Context, pi: PendingIntent, fill: Intent?) {
    pi.send(ctx, 0, fill, null, null, null, launchOptions(pi))
  }

  /** Runs one of the notification's buttons. With [text], fills in its reply box first. */
  fun act(ctx: Context, key: String, index: Int, text: String?): Boolean {
    val sbn = find(key) ?: throw IllegalStateException("This notification is gone")
    val action = sbn.notification.actions?.getOrNull(index)
        ?: throw IllegalStateException("This button is gone")
    val inputs = action.remoteInputs
    if (text != null && inputs != null && inputs.isNotEmpty()) {
      val results = Bundle()
      inputs.filter { it.allowFreeFormInput }.forEach { results.putCharSequence(it.resultKey, text) }
      val fill = Intent().addFlags(Intent.FLAG_RECEIVER_FOREGROUND)
      RemoteInput.addResultsToIntent(inputs, fill, results)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        RemoteInput.setResultsSource(fill, RemoteInput.SOURCE_FREE_FORM_INPUT)
      }
      send(ctx, action.actionIntent, fill)
    } else {
      send(ctx, action.actionIntent, null)
    }
    return true
  }

  /** Opens what the notification points at (usually the chat), like tapping it in the shade. */
  fun open(ctx: Context, key: String): Boolean {
    val sbn = find(key) ?: return false
    val n = sbn.notification
    val pi = n.contentIntent ?: return false
    return try {
      send(ctx, pi, null)
      if ((n.flags and Notification.FLAG_AUTO_CANCEL) != 0) dismiss(key)
      true
    } catch (_: Exception) {
      false
    }
  }

  fun dismiss(key: String): Boolean {
    val s = service() ?: return false
    return try {
      s.cancelNotification(key)
      true
    } catch (_: Exception) {
      false
    }
  }
}
