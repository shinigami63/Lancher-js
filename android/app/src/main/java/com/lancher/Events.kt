package com.lancher

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.util.Base64
import com.facebook.react.bridge.ReactApplicationContext
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/** Sends named events (with a JSON string payload) to the JS side. */
object LancherEvents {
  @Volatile var context: ReactApplicationContext? = null

  fun emit(name: String, json: String = "{}"): Boolean {
    val ctx = context ?: return false
    if (!ctx.hasActiveReactInstance()) return false
    return try {
      ctx.emitDeviceEvent(name, json)
      true
    } catch (_: Exception) {
      false
    }
  }
}

/**
 * Claude bridge. Commands arrive as broadcasts from the phone shell:
 *
 *   am broadcast -p com.lancher -a com.lancher.COMMAND \
 *     --es token <TOKEN> --es cmd '{"cmd":"get_state"}'
 *
 * The JSON reply is returned as the broadcast's result data, which `am` prints. Android gives a
 * broadcast about 9 seconds, so longer jobs and the usual route are LocalEndpoint (Endpoint.kt).
 */
class BridgeReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val prefs = context.getSharedPreferences("bridge", Context.MODE_PRIVATE)
    if (!prefs.getBoolean("enabled", false)) {
      resultData = BridgeHub.error("Claude bridge is off. Turn it on in Lancher > Settings > Claude bridge.")
      return
    }
    val expected = prefs.getString("token", null)
    if (expected.isNullOrEmpty() || intent.getStringExtra("token") != expected) {
      resultData = BridgeHub.error("Wrong or missing token.")
      return
    }
    var cmd = intent.getStringExtra("cmd")
    intent.getStringExtra("cmd64")?.let {
      cmd = try {
        String(Base64.decode(it, Base64.DEFAULT))
      } catch (_: Exception) {
        null
      }
    }
    val payload = cmd ?: "{\"cmd\":\"help\"}"
    val pending = goAsync()
    BridgeHub.dispatch(payload) { result ->
      try {
        pending.resultCode = 1
        pending.resultData = result
      } finally {
        pending.finish()
      }
    }
  }
}

object BridgeHub {
  private val waiting = ConcurrentHashMap<String, (String) -> Unit>()
  private val main = Handler(Looper.getMainLooper())

  fun error(msg: String): String = JSONObject().put("ok", false).put("error", msg).toString()

  fun dispatch(cmd: String, timeoutMs: Long = 9000, done: (String) -> Unit) {
    val id = UUID.randomUUID().toString()
    waiting[id] = done
    val sent = LancherEvents.emit(
        "bridgeCommand", JSONObject().put("id", id).put("cmd", cmd).toString())
    if (!sent) {
      waiting.remove(id)
      done(error("Lancher is not running. Press the Home button on the phone, then try again."))
      return
    }
    main.postDelayed({
      waiting.remove(id)?.invoke(error("Timed out waiting for the launcher to answer."))
    }, timeoutMs)
  }

  fun respond(id: String, json: String) {
    waiting.remove(id)?.invoke(json)
  }
}
