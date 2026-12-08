package com.lancher

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.IntentCompat
import androidx.core.content.pm.PackageInfoCompat
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * Self-update: downloads a new Lancher APK from the GitHub release, checks that it really is
 * a newer Lancher, and hands it to Android's installer. Android itself also refuses an APK
 * signed with a different key, so only builds from this project can replace the app.
 */
object Updater {
  private const val MAX_REDIRECTS = 6

  /** The confirm screen Android asked us to show, kept so the UI can show it again. */
  @Volatile var pendingConfirm: Intent? = null

  fun buildInfo(ctx: Context): JSONObject {
    val pm = ctx.packageManager
    val info = pm.getPackageInfo(ctx.packageName, 0)
    val meta = try {
      pm.getApplicationInfo(ctx.packageName, PackageManager.GET_META_DATA).metaData
    } catch (_: Exception) {
      null
    }
    val sha = meta?.get("lancher.sha")?.toString()?.removePrefix("g") ?: ""
    return JSONObject()
        .put("versionName", info.versionName ?: "")
        .put("versionCode", PackageInfoCompat.getLongVersionCode(info))
        .put("sha", sha)
        .put("installedAt", info.firstInstallTime)
        .put("updatedAt", info.lastUpdateTime)
  }

  fun canInstall(ctx: Context): Boolean =
      Build.VERSION.SDK_INT < Build.VERSION_CODES.O || ctx.packageManager.canRequestPackageInstalls()

  /**
   * Downloads the APK to the cache, reporting progress, then verifies it. Returns the file and
   * the version found inside it. Runs on a background thread.
   */
  fun download(
      ctx: Context,
      url: String,
      expectedSha256: String?,
      onProgress: (Long, Long) -> Unit,
  ): Pair<File, JSONObject> {
    val dir = File(ctx.cacheDir, "update").apply { mkdirs() }
    dir.listFiles()?.forEach { it.delete() }
    val part = File(dir, "Lancher.apk.part")
    val apk = File(dir, "Lancher.apk")

    val conn = open(url)
    val total = conn.contentLengthLong
    val digest = MessageDigest.getInstance("SHA-256")
    try {
      conn.inputStream.use { input ->
        part.outputStream().use { out ->
          val buf = ByteArray(64 * 1024)
          var done = 0L
          var lastReport = 0L
          while (true) {
            val n = input.read(buf)
            if (n < 0) break
            out.write(buf, 0, n)
            digest.update(buf, 0, n)
            done += n
            val now = System.currentTimeMillis()
            if (now - lastReport > 200) {
              lastReport = now
              onProgress(done, total)
            }
          }
          onProgress(done, total)
        }
      }
    } finally {
      conn.disconnect()
    }

    if (!expectedSha256.isNullOrBlank()) {
      val got = digest.digest().joinToString("") { "%02x".format(it) }
      if (!got.equals(expectedSha256.trim(), ignoreCase = true)) {
        part.delete()
        throw IOException("The download was damaged (checksum does not match). Try again.")
      }
    }
    if (!part.renameTo(apk)) throw IOException("Could not save the download")

    val info = ctx.packageManager.getPackageArchiveInfo(apk.path, 0)
        ?: run {
          apk.delete()
          throw IOException("The downloaded file is not an Android app")
        }
    if (info.packageName != ctx.packageName) {
      apk.delete()
      throw IOException("The downloaded app is not Lancher (${info.packageName})")
    }
    val current = PackageInfoCompat.getLongVersionCode(
        ctx.packageManager.getPackageInfo(ctx.packageName, 0))
    val incoming = PackageInfoCompat.getLongVersionCode(info)
    if (incoming <= current) {
      apk.delete()
      throw IOException("You already have this version (build $current)")
    }
    return apk to JSONObject()
        .put("path", apk.path)
        .put("versionName", info.versionName ?: "")
        .put("versionCode", incoming)
  }

  /** Follows GitHub's redirects (github.com → its download servers) by hand, https only. */
  private fun open(url: String): HttpURLConnection {
    var current = URL(url)
    repeat(MAX_REDIRECTS) {
      if (current.protocol != "https") throw IOException("Refusing a non-https download")
      val conn = current.openConnection() as HttpURLConnection
      conn.instanceFollowRedirects = false
      conn.connectTimeout = 15_000
      conn.readTimeout = 30_000
      conn.setRequestProperty("User-Agent", "Lancher-updater")
      conn.setRequestProperty("Accept", "application/octet-stream")
      val code = conn.responseCode
      if (code in 300..399) {
        val next = conn.getHeaderField("Location") ?: throw IOException("Bad redirect")
        conn.disconnect()
        current = URL(current, next)
        return@repeat
      }
      if (code !in 200..299) {
        conn.disconnect()
        throw IOException(
            if (code == 404) "The update is not on GitHub right now. Try again in a minute."
            else "Download failed (HTTP $code)")
      }
      return conn
    }
    throw IOException("Too many redirects")
  }

  /** Starts Android's installer for the downloaded APK. The result arrives at [UpdateStatusReceiver]. */
  fun install(ctx: Context, apk: File) {
    val installer = ctx.packageManager.packageInstaller
    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
    params.setAppPackageName(ctx.packageName)
    params.setSize(apk.length())
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      // With UPDATE_PACKAGES_WITHOUT_USER_ACTION (in the manifest), Android 12+ lets an app
      // update itself without the confirm screen. Older phones still show it.
      params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
    }
    val sessionId = installer.createSession(params)
    try {
      installer.openSession(sessionId).use { session ->
        session.openWrite("base.apk", 0, apk.length()).use { out ->
          apk.inputStream().use { it.copyTo(out) }
          session.fsync(out)
        }
        val intent = Intent(ctx, UpdateStatusReceiver::class.java)
            .setAction(UpdateStatusReceiver.ACTION)
            .setPackage(ctx.packageName)
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or
            (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
        val pending = PendingIntent.getBroadcast(ctx, sessionId, intent, flags)
        session.commit(pending.intentSender)
      }
    } catch (e: Exception) {
      try {
        installer.abandonSession(sessionId)
      } catch (_: Exception) {}
      throw e
    }
  }

  fun emit(state: String, message: String? = null) {
    val o = JSONObject().put("state", state)
    if (message != null) o.put("message", message)
    LancherEvents.emit("updateStatus", o.toString())
  }
}

/** Receives the installer's answer: show its confirm screen, or report success or failure. */
class UpdateStatusReceiver : BroadcastReceiver() {
  companion object {
    const val ACTION = "com.lancher.UPDATE_STATUS"
  }

  override fun onReceive(context: Context, intent: Intent) {
    when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, Int.MIN_VALUE)) {
      PackageInstaller.STATUS_PENDING_USER_ACTION -> {
        val confirm = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java)
        if (confirm == null) {
          Updater.emit("failed", "Android did not show the install screen")
          return
        }
        confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        Updater.pendingConfirm = confirm
        Updater.emit("confirm")
        try {
          context.startActivity(confirm)
        } catch (_: Exception) {
          // The UI offers a "Continue" button that shows it from the foreground.
        }
      }
      PackageInstaller.STATUS_SUCCESS -> {
        Updater.pendingConfirm = null
        Updater.emit("done")
      }
      else -> {
        Updater.pendingConfirm = null
        val msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
        Updater.emit(
            if (status == PackageInstaller.STATUS_FAILURE_ABORTED) "cancelled" else "failed",
            when (status) {
              PackageInstaller.STATUS_FAILURE_ABORTED -> "Install cancelled"
              PackageInstaller.STATUS_FAILURE_CONFLICT ->
                "This update is signed differently from the installed Lancher. Uninstall Lancher once, then install the new APK from GitHub."
              PackageInstaller.STATUS_FAILURE_STORAGE -> "Not enough storage for the update"
              PackageInstaller.STATUS_FAILURE_INCOMPATIBLE -> "This update does not support your phone"
              PackageInstaller.STATUS_FAILURE_BLOCKED -> "Android blocked the update" + (msg?.let { " ($it)" } ?: "")
              else -> "The update failed" + (msg?.let { " ($it)" } ?: "")
            })
      }
    }
  }
}
