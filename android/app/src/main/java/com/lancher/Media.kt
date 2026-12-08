package com.lancher

import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSession
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Base64
import org.json.JSONObject
import java.io.ByteArrayOutputStream

/**
 * What is playing on the phone, for widgets, and its play / pause / skip buttons. Android hands
 * the media sessions to apps with notification access, so this runs with the badge listener.
 */
object MediaHub {
  private const val ART_SIZE = 320
  /** A paused player stops counting as "running" after this long. */
  private const val PAUSED_MS = 10 * 60 * 1000L

  private val main = Handler(Looper.getMainLooper())
  private var manager: MediaSessionManager? = null
  private var appContext: Context? = null
  private val watched = HashMap<MediaSession.Token, Pair<MediaController, MediaController.Callback>>()
  private val pausedSince = HashMap<MediaSession.Token, Long>()
  private var sessions: List<MediaController> = emptyList()
  @Volatile private var current: MediaController? = null
  @Volatile private var last = "{\"media\":null}"
  private var artKey = ""
  private var art = ""

  private val listener =
      MediaSessionManager.OnActiveSessionsChangedListener { list -> watch(list ?: emptyList()) }
  private val publish = Runnable { push() }

  fun start(ctx: Context) {
    main.post {
      if (manager != null) return@post
      try {
        val m = ctx.getSystemService(MediaSessionManager::class.java)
        val component = ComponentName(ctx, BadgeService::class.java)
        m.addOnActiveSessionsChangedListener(listener, component, main)
        manager = m
        appContext = ctx.applicationContext
        watch(m.getActiveSessions(component))
      } catch (_: Exception) {}
    }
  }

  fun stop() {
    main.post {
      try {
        manager?.removeOnActiveSessionsChangedListener(listener)
      } catch (_: Exception) {}
      manager = null
      watch(emptyList())
    }
  }

  /** The last known state as {"media": {...} | null}; also looks again in the background. */
  fun snapshot(): String {
    main.post(publish)
    return last
  }

  private fun later(ms: Long) {
    main.removeCallbacks(publish)
    main.postDelayed(publish, ms)
  }

  private fun watch(list: List<MediaController>) {
    sessions = list
    val alive = list.map { it.sessionToken }.toSet()
    val gone = watched.keys.filter { it !in alive }
    for (token in gone) {
      watched.remove(token)?.let { (c, cb) -> c.unregisterCallback(cb) }
      pausedSince.remove(token)
    }
    for (c in list) {
      if (c.sessionToken in watched) continue
      val cb = object : MediaController.Callback() {
        override fun onPlaybackStateChanged(state: PlaybackState?) = later(150)
        override fun onMetadataChanged(metadata: MediaMetadata?) = later(150)
        override fun onSessionDestroyed() = later(150)
      }
      c.registerCallback(cb, main)
      watched[c.sessionToken] = c to cb
    }
    later(50)
  }

  private fun isPlaying(state: Int?) = when (state) {
    PlaybackState.STATE_PLAYING,
    PlaybackState.STATE_BUFFERING,
    PlaybackState.STATE_CONNECTING,
    PlaybackState.STATE_FAST_FORWARDING,
    PlaybackState.STATE_REWINDING,
    PlaybackState.STATE_SKIPPING_TO_NEXT,
    PlaybackState.STATE_SKIPPING_TO_PREVIOUS,
    PlaybackState.STATE_SKIPPING_TO_QUEUE_ITEM -> true
    else -> false
  }

  /** The session that is playing, else the one paused most recently (if not long ago). */
  private fun pick(): MediaController? {
    val now = SystemClock.elapsedRealtime()
    var paused: MediaController? = null
    var pausedAt = 0L
    for (c in sessions) {
      val st = c.playbackState ?: continue
      val token = c.sessionToken
      if (isPlaying(st.state)) {
        pausedSince.remove(token)
        return c
      }
      if (st.state != PlaybackState.STATE_PAUSED) {
        pausedSince.remove(token)
        continue
      }
      val since = pausedSince.getOrPut(token) { st.lastPositionUpdateTime.takeIf { it > 0 } ?: now }
      if (now - since < PAUSED_MS && (paused == null || since > pausedAt)) {
        paused = c
        pausedAt = since
      }
    }
    return paused
  }

  private fun push() {
    val ctx = appContext
    val json = try {
      val c = if (manager == null) null else pick()
      current = c
      val media: Any = if (c == null || ctx == null) JSONObject.NULL else describe(ctx, c)
      // Come back when a paused player is due to disappear.
      if (c != null && !isPlaying(c.playbackState?.state)) {
        val since = pausedSince[c.sessionToken] ?: SystemClock.elapsedRealtime()
        main.removeCallbacks(publish)
        main.postDelayed(publish, maxOf(1000L, since + PAUSED_MS - SystemClock.elapsedRealtime() + 500))
      }
      JSONObject().put("media", media).toString()
    } catch (_: Exception) {
      "{\"media\":null}"
    }
    if (json != last) {
      last = json
      LancherEvents.emit("media", json)
    }
  }

  private fun MediaMetadata.first(vararg keys: String): String =
      keys.firstNotNullOfOrNull { getText(it)?.toString()?.trim()?.takeIf { s -> s.isNotEmpty() } }.orEmpty()

  private fun describe(ctx: Context, c: MediaController): JSONObject {
    val st = c.playbackState
    val md = c.metadata
    val pkg = c.packageName
    val label = try {
      ctx.packageManager.getApplicationLabel(ctx.packageManager.getApplicationInfo(pkg, 0)).toString()
    } catch (_: Exception) {
      pkg
    }
    val title = md?.first(MediaMetadata.METADATA_KEY_TITLE, MediaMetadata.METADATA_KEY_DISPLAY_TITLE).orEmpty()
    val artist = md?.first(
        MediaMetadata.METADATA_KEY_ARTIST,
        MediaMetadata.METADATA_KEY_ALBUM_ARTIST,
        MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE).orEmpty()
    val updated = st?.lastPositionUpdateTime ?: 0L
    val actions = st?.actions ?: 0L
    return JSONObject()
        .put("pkg", pkg)
        .put("app", label)
        .put("title", title.ifEmpty { label })
        .put("artist", artist)
        .put("art", artwork(md, "$pkg|$title|$artist"))
        .put("playing", isPlaying(st?.state))
        .put("position", maxOf(0L, st?.position ?: 0L))
        .put("duration", maxOf(0L, md?.getLong(MediaMetadata.METADATA_KEY_DURATION) ?: 0L))
        .put("updatedAt",
            System.currentTimeMillis() - if (updated > 0) SystemClock.elapsedRealtime() - updated else 0L)
        .put("speed", (st?.playbackSpeed ?: 1f).toDouble())
        .put("canPrevious", actions and PlaybackState.ACTION_SKIP_TO_PREVIOUS != 0L)
        .put("canNext", actions and PlaybackState.ACTION_SKIP_TO_NEXT != 0L)
        .put("canSeek", actions and PlaybackState.ACTION_SEEK_TO != 0L)
  }

  /** The cover as a small data: URL (or the web address the player gave), "" if none. */
  private fun artwork(md: MediaMetadata?, id: String): String {
    if (md == null) return ""
    val bmp: Bitmap? = md.getBitmap(MediaMetadata.METADATA_KEY_ART)
        ?: md.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART)
        ?: md.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON)
    if (bmp == null) {
      val uri = md.first(
          MediaMetadata.METADATA_KEY_ART_URI,
          MediaMetadata.METADATA_KEY_ALBUM_ART_URI,
          MediaMetadata.METADATA_KEY_DISPLAY_ICON_URI)
      return if (uri.startsWith("https://")) uri else ""
    }
    val key = "$id|${bmp.width}x${bmp.height}"
    if (key == artKey) return art
    val scale = minOf(1f, ART_SIZE.toFloat() / maxOf(bmp.width, bmp.height))
    val small = Bitmap.createScaledBitmap(
        bmp, maxOf(1, (bmp.width * scale).toInt()), maxOf(1, (bmp.height * scale).toInt()), true)
    val out = ByteArrayOutputStream()
    small.compress(Bitmap.CompressFormat.JPEG, 85, out)
    art = "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    artKey = key
    return art
  }

  fun control(ctx: Context, action: String, value: Double): Boolean {
    val c = current ?: return false
    return try {
      val t = c.transportControls
      when (action) {
        "playPause" -> if (isPlaying(c.playbackState?.state)) t.pause() else t.play()
        "play" -> t.play()
        "pause" -> t.pause()
        "next" -> t.skipToNext()
        "previous" -> t.skipToPrevious()
        "seek" -> t.seekTo(value.toLong())
        "open" -> {
          val screen = c.sessionActivity
          if (screen != null) {
            NotificationHub.send(ctx, screen, null)
          } else {
            val intent = ctx.packageManager.getLaunchIntentForPackage(c.packageName) ?: return false
            ctx.startActivity(intent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
          }
        }
        else -> return false
      }
      true
    } catch (_: Exception) {
      false
    }
  }
}
