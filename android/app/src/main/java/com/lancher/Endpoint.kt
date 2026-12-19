package com.lancher

import android.content.Context
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.security.MessageDigest
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * The Claude bridge's local endpoint: a tiny HTTP server on 127.0.0.1 that hands commands to the
 * same handler as the broadcast receiver, but with no 9 second limit and a plain answer.
 *
 *   curl -s -H "X-Lancher-Token: <token>" --data-binary '{"cmd":"get_state"}' http://127.0.0.1:47615/cmd
 *
 * It listens on the loopback address only, needs the token, refuses browsers (any request with an
 * Origin header) and requests whose Host isn't the loopback address (DNS rebinding).
 */
object LocalEndpoint {
  const val PORT = 47615
  private const val MAX_HEAD = 16 * 1024
  private const val MAX_BODY = 2 * 1024 * 1024
  private const val ANSWER_MS = 30_000L

  private val pool = Executors.newCachedThreadPool()

  @Volatile private var server: ServerSocket? = null
  @Volatile private var token = ""

  val running: Boolean get() = server?.isClosed == false

  fun currentToken(): String = token

  /** Called when Lancher starts and whenever the bridge switch or token changes. */
  @Synchronized
  fun apply(ctx: Context, enabled: Boolean, newToken: String) {
    token = if (enabled) newToken else ""
    if (token.isEmpty()) {
      stop()
      BridgeFiles.remove(ctx)
      return
    }
    start()
    BridgeFiles.write(ctx, token, force = false)
  }

  /** Brings the endpoint up as soon as the process starts, before the screen is drawn. */
  @Synchronized
  fun startFromPrefs(ctx: Context) {
    val p = ctx.getSharedPreferences("bridge", Context.MODE_PRIVATE)
    val t = p.getString("token", "") ?: ""
    if (p.getBoolean("enabled", false) && t.isNotEmpty()) {
      token = t
      start()
    }
  }

  private fun start() {
    if (running) return
    try {
      val s = ServerSocket()
      s.reuseAddress = true
      s.bind(InetSocketAddress(InetAddress.getByName("127.0.0.1"), PORT), 8)
      server = s
      pool.execute {
        while (!s.isClosed) {
          try {
            val c = s.accept()
            pool.execute { handle(c) }
          } catch (_: Exception) {
            if (s.isClosed) break
          }
        }
      }
    } catch (_: Exception) {
      server = null
    }
  }

  private fun stop() {
    try {
      server?.close()
    } catch (_: Exception) {}
    server = null
  }

  private fun handle(sock: Socket) {
    sock.use { s ->
      try {
        s.soTimeout = 10_000
        val input = BufferedInputStream(s.getInputStream())
        val out = s.getOutputStream()

        val head = StringBuilder()
        while (true) {
          val b = input.read()
          if (b < 0 || head.length > MAX_HEAD) return
          head.append(b.toChar())
          if (head.length >= 4 && head.endsWith("\r\n\r\n")) break
        }
        val lines = head.toString().split("\r\n")
        val parts = lines[0].split(" ")
        val method = parts.getOrNull(0) ?: ""
        val path = (parts.getOrNull(1) ?: "/").substringBefore('?')
        val headers = HashMap<String, String>()
        for (l in lines.drop(1)) {
          val i = l.indexOf(':')
          if (i > 0) headers[l.substring(0, i).trim().lowercase()] = l.substring(i + 1).trim()
        }

        val host = headers["host"]?.lowercase() ?: ""
        if (host !in setOf("127.0.0.1:$PORT", "localhost:$PORT", "127.0.0.1", "localhost") ||
            headers.containsKey("origin")) {
          reply(out, 403, BridgeHub.error("Not allowed."))
          return
        }

        if (method == "GET" && path == "/ping") {
          reply(out, 200, JSONObject().put("ok", true).put("pong", true).toString())
          return
        }
        if (method != "POST" || (path != "/cmd" && path != "/")) {
          reply(out, 404, BridgeHub.error("Send a POST to /cmd with the command as the body."))
          return
        }

        val expected = token
        if (expected.isEmpty()) {
          reply(out, 503, BridgeHub.error("Claude bridge is off. Turn it on in Lancher > Settings > Claude bridge."))
          return
        }
        val sent = headers["x-lancher-token"] ?: headers["authorization"]?.removePrefix("Bearer ") ?: ""
        if (!MessageDigest.isEqual(sent.toByteArray(), expected.toByteArray())) {
          reply(out, 401, BridgeHub.error("Wrong or missing token."))
          return
        }

        val length = headers["content-length"]?.toIntOrNull() ?: 0
        if (length > MAX_BODY) {
          reply(out, 413, BridgeHub.error("Command is too long."))
          return
        }
        val buf = ByteArray(length)
        var off = 0
        while (off < length) {
          val r = input.read(buf, off, length - off)
          if (r < 0) break
          off += r
        }
        val payload = String(buf, 0, off, Charsets.UTF_8).ifBlank { "{\"cmd\":\"help\"}" }

        var answer = ""
        val latch = CountDownLatch(1)
        BridgeHub.dispatch(payload, ANSWER_MS) {
          answer = it
          latch.countDown()
        }
        latch.await(ANSWER_MS + 3000, TimeUnit.MILLISECONDS)
        reply(out, 200, answer.ifEmpty { BridgeHub.error("No answer from the launcher.") })
      } catch (_: Exception) {
        // A dropped connection: nothing to tell.
      }
    }
  }

  private fun reply(out: java.io.OutputStream, code: Int, json: String) {
    val reason = when (code) {
      200 -> "OK"
      401 -> "Unauthorized"
      403 -> "Forbidden"
      404 -> "Not Found"
      413 -> "Payload Too Large"
      503 -> "Service Unavailable"
      else -> "Error"
    }
    val body = json.toByteArray(Charsets.UTF_8)
    val head = "HTTP/1.1 $code $reason\r\n" +
        "Content-Type: application/json; charset=utf-8\r\n" +
        "Content-Length: ${body.size}\r\n" +
        "Cache-Control: no-store\r\n" +
        "Connection: close\r\n\r\n"
    out.write(head.toByteArray(Charsets.ISO_8859_1))
    out.write(body)
    out.flush()
  }
}

/**
 * Where Claude finds the endpoint and token without being told them each time. Both files stay on
 * the phone (the token is never sent anywhere):
 *
 *  - Termux: ~/.lancher/bridge.env and bridge.json (plus a `lancher` helper script), written
 *    through Termux's RUN_COMMAND when Termux is installed and Lancher is allowed to use it.
 *  - Lancher's own folder: Android/data/com.lancher/files/bridge.env and bridge.json, which a
 *    shell with more rights (Shizuku, adb) can read.
 */
object BridgeFiles {
  private const val VERSION = "1"

  // A "§" stands for a dollar sign, so the shell text below isn't read as a Kotlin template.
  private fun sh(text: String) = text.replace('§', '$')

  private val HELPER = sh(
      """#!/data/data/com.termux/files/usr/bin/sh
# Send one command to Lancher's Claude bridge and print the JSON answer.
#   lancher get_state          lancher '{"cmd":"list_apps","filter":"wa"}'
. "§HOME/.lancher/bridge.env" || exit 2
CMD=§{1:-help}
case "§CMD" in
  \{*) ;;
  *) CMD="{\"cmd\":\"§CMD\"}" ;;
esac
printf '%s' "§CMD" | curl -s --max-time 40 -H "X-Lancher-Token: §LANCHER_TOKEN" --data-binary @- "§LANCHER_URL/cmd"
echo""")

  private val WRITE = sh(
      """umask 077
d="§HOME/.lancher"
mkdir -p "§d"
printf '%s\n' "§1" > "§d/bridge.json"
printf '%s\n' "§2" > "§d/bridge.env"
printf '%s\n' "§3" > "§d/lancher"
chmod 700 "§d/lancher"""")

  private val REMOVE = sh("""rm -f "§HOME/.lancher/bridge.json" "§HOME/.lancher/bridge.env" "§HOME/.lancher/lancher"""")

  private fun prefs(ctx: Context) = ctx.getSharedPreferences("bridge", Context.MODE_PRIVATE)

  private fun url() = "http://127.0.0.1:${LocalEndpoint.PORT}"

  private fun json(token: String) =
      JSONObject().put("url", url()).put("port", LocalEndpoint.PORT).put("token", token).toString()

  private fun env(token: String) = "LANCHER_URL=${url()}\nLANCHER_TOKEN=$token"

  /** Writes the files. With [force] it rewrites the Termux ones even if nothing changed. */
  fun write(ctx: Context, token: String, force: Boolean): JSONObject {
    val result = JSONObject().put("running", LocalEndpoint.running).put("port", LocalEndpoint.PORT)
    try {
      val dir = ctx.getExternalFilesDir(null)
      if (dir != null) {
        dir.mkdirs()
        File(dir, "bridge.json").writeText(json(token))
        File(dir, "bridge.env").writeText(env(token))
        result.put("appFolder", dir.path)
      }
    } catch (_: Exception) {}

    val installed = TermuxRunner.installed(ctx)
    val allowed = installed && TermuxRunner.allowed(ctx)
    result.put("termuxInstalled", installed).put("termuxAllowed", allowed)
    val stamp = "$VERSION:$token"
    val p = prefs(ctx)
    if (allowed && (force || p.getString("files_stamp", "") != stamp)) {
      if (TermuxRunner.shell(ctx, WRITE, listOf(json(token), env(token), HELPER), "Lancher: bridge files")) {
        p.edit().putString("files_stamp", stamp).apply()
        result.put("termuxFilesRequested", true)
      }
    }
    return result
  }

  /** The bridge went off: take the token away from both places. */
  fun remove(ctx: Context) {
    try {
      val dir = ctx.getExternalFilesDir(null)
      File(dir, "bridge.json").delete()
      File(dir, "bridge.env").delete()
    } catch (_: Exception) {}
    val p = prefs(ctx)
    if (!p.getString("files_stamp", "").isNullOrEmpty()) {
      if (TermuxRunner.installed(ctx) && TermuxRunner.allowed(ctx)) {
        TermuxRunner.shell(ctx, REMOVE, emptyList(), "Lancher: remove bridge files")
      }
      p.edit().remove("files_stamp").apply()
    }
  }
}
