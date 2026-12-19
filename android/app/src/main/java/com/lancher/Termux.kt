package com.lancher

import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/**
 * Runs the user's own Termux actions for widgets (lancher.run) and the Claude bridge.
 *
 * Only scripts in Termux's ~/.lancher/actions folder can run, picked by a plain name: a widget
 * can never hand Termux a command line of its own. Whoever can put a script in that folder
 * already controls Termux, so the folder is the allow-list.
 */
object TermuxRunner {
  const val PACKAGE = "com.termux"
  const val PERMISSION = "com.termux.permission.RUN_COMMAND"
  private const val HOME = "/data/data/com.termux/files/home"
  private const val BASH = "/data/data/com.termux/files/usr/bin/bash"
  const val FOLDER = "~/.lancher/actions"
  private const val TIMEOUT_MS = 3 * 60_000L

  val NAME = Regex("[A-Za-z0-9_-]{1,40}")

  private val ids = AtomicInteger(1)
  private val waiting = ConcurrentHashMap<Int, (JSONObject) -> Unit>()
  private val main = Handler(Looper.getMainLooper())

  fun installed(ctx: Context): Boolean = try {
    ctx.packageManager.getPackageInfo(PACKAGE, 0)
    true
  } catch (_: PackageManager.NameNotFoundException) {
    false
  }

  fun allowed(ctx: Context): Boolean =
      ContextCompat.checkSelfPermission(ctx, PERMISSION) == PackageManager.PERMISSION_GRANTED

  fun failure(message: String): JSONObject = JSONObject().put("ok", false).put("error", message)

  /** Starts ~/.lancher/actions/<name>.sh in the background; [done] gets the result once. */
  fun run(ctx: Context, name: String, done: (JSONObject) -> Unit) {
    val id = ids.getAndIncrement()
    var answered = false
    val once: (JSONObject) -> Unit = { result ->
      synchronized(this) {
        if (!answered) {
          answered = true
          waiting.remove(id)
          main.post { done(result) }
        }
      }
    }
    waiting[id] = once
    main.postDelayed({ once(failure("No answer from Termux after 3 minutes")) }, TIMEOUT_MS)

    val back = Intent(ctx, TermuxResultReceiver::class.java).putExtra("id", id).putExtra("name", name)
    val flags = PendingIntent.FLAG_ONE_SHOT or
        (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
    val pending = PendingIntent.getBroadcast(ctx, id, back, flags)

    val intent = Intent("com.termux.RUN_COMMAND")
        .setClassName(PACKAGE, "com.termux.app.RunCommandService")
        .putExtra("com.termux.RUN_COMMAND_PATH", BASH)
        .putExtra("com.termux.RUN_COMMAND_ARGUMENTS", arrayOf("$HOME/.lancher/actions/$name.sh"))
        .putExtra("com.termux.RUN_COMMAND_WORKDIR", HOME)
        .putExtra("com.termux.RUN_COMMAND_BACKGROUND", true)
        .putExtra("com.termux.RUN_COMMAND_COMMAND_LABEL", "Lancher: $name")
        .putExtra("com.termux.RUN_COMMAND_PENDING_INTENT", pending)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        ctx.startForegroundService(intent)
      } else {
        ctx.startService(intent)
      }
    } catch (e: Exception) {
      once(failure("Couldn't reach Termux: ${e.message ?: e.javaClass.simpleName}"))
    }
  }

  /**
   * Runs a shell script in Termux in the background and doesn't wait for it. The script is
   * Lancher's own (never a widget's or Claude's); [args] arrive in it as $1, $2, ...
   */
  fun shell(ctx: Context, script: String, args: List<String>, label: String): Boolean {
    val intent = Intent("com.termux.RUN_COMMAND")
        .setClassName(PACKAGE, "com.termux.app.RunCommandService")
        .putExtra("com.termux.RUN_COMMAND_PATH", BASH)
        .putExtra("com.termux.RUN_COMMAND_ARGUMENTS", arrayOf("-c", script, "lancher") + args.toTypedArray())
        .putExtra("com.termux.RUN_COMMAND_WORKDIR", HOME)
        .putExtra("com.termux.RUN_COMMAND_BACKGROUND", true)
        .putExtra("com.termux.RUN_COMMAND_COMMAND_LABEL", label)
    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        ctx.startForegroundService(intent)
      } else {
        ctx.startService(intent)
      }
      true
    } catch (_: Exception) {
      false
    }
  }

  /** Termux's answer, turned into {ok, code, stdout, stderr, error}. */
  fun answered(intent: Intent) {
    val id = intent.getIntExtra("id", -1)
    val done = waiting[id] ?: return
    val name = intent.getStringExtra("name") ?: ""
    val r = intent.getBundleExtra("result")
    if (r == null) {
      done(failure("Termux sent no result"))
      return
    }
    val err = r.getInt("err", Activity.RESULT_OK)
    val errmsg = r.getString("errmsg").orEmpty()
    val stdout = r.getString("stdout").orEmpty()
    val stderr = r.getString("stderr").orEmpty()
    val code = if (r.containsKey("exitCode")) r.getInt("exitCode") else -1
    val out = JSONObject()
        .put("code", code)
        .put("stdout", stdout.takeLast(2000))
        .put("stderr", stderr.takeLast(1000))
    when {
      err != Activity.RESULT_OK -> out.put("ok", false).put(
          "error",
          if (errmsg.contains("allow-external-apps")) {
            "Termux blocks other apps. Set allow-external-apps = true in ~/.termux/termux.properties"
          } else {
            errmsg.lineSequence().firstOrNull { it.isNotBlank() }?.take(300) ?: "Termux couldn't run it"
          })
      code == 127 && stderr.contains("No such file") -> out.put("ok", false)
          .put("error", "No action called $name in Termux ($FOLDER)")
      code != 0 -> out.put("ok", false).put(
          "error",
          stderr.lineSequence().lastOrNull { it.isNotBlank() }?.take(300) ?: "It stopped with code $code")
      else -> out.put("ok", true)
    }
    done(out)
  }
}

/** Receives Termux's result for one action (through the PendingIntent above). */
class TermuxResultReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    TermuxRunner.answered(intent)
  }
}
