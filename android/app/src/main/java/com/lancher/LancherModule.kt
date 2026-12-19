package com.lancher

import android.app.Activity
import android.app.WallpaperColors
import android.app.WallpaperManager
import android.app.role.RoleManager
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.ContentValues
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.LauncherApps
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.UserHandle
import android.provider.AlarmClock
import android.provider.CalendarContract
import android.provider.ContactsContract
import android.provider.MediaStore
import android.provider.Settings
import android.view.HapticFeedbackConstants
import android.view.WindowManager
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.modules.core.PermissionAwareActivity
import com.facebook.react.modules.core.PermissionListener
import com.lancher.specs.NativeLancherSpec
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors

class LancherModule(private val ctx: ReactApplicationContext) :
    NativeLancherSpec(ctx), ActivityEventListener {

  private val io = Executors.newSingleThreadExecutor()
  private val work = Executors.newFixedThreadPool(2)
  private val main = Handler(Looper.getMainLooper())
  private val apps = AppRepository(ctx)
  private val launcherApps = ctx.getSystemService(LauncherApps::class.java)
  private val pending = HashMap<Int, (Int, Intent?) -> Unit>()
  private var nextRequest = 4100

  private val packageCallback = object : LauncherApps.Callback() {
    private fun changed() {
      LancherEvents.emit("appsChanged")
    }
    override fun onPackageRemoved(packageName: String?, user: UserHandle?) = changed()
    override fun onPackageAdded(packageName: String?, user: UserHandle?) = changed()
    override fun onPackageChanged(packageName: String?, user: UserHandle?) = changed()
    override fun onPackagesAvailable(p: Array<out String>?, user: UserHandle?, replacing: Boolean) = changed()
    override fun onPackagesUnavailable(p: Array<out String>?, user: UserHandle?, replacing: Boolean) = changed()
  }

  init {
    LancherEvents.context = ctx
    ctx.addActivityEventListener(this)
    try {
      launcherApps.registerCallback(packageCallback, main)
    } catch (_: Exception) {}
  }

  override fun invalidate() {
    try {
      launcherApps.unregisterCallback(packageCallback)
    } catch (_: Exception) {}
    if (LancherEvents.context === ctx) LancherEvents.context = null
    super.invalidate()
  }

  override fun getName() = NAME

  // ---------------------------------------------------------------- helpers

  private fun bg(promise: Promise, block: () -> Any?) {
    work.execute {
      try {
        promise.resolve(block())
      } catch (e: Exception) {
        promise.reject("E_LANCHER", e.message ?: e.toString(), e)
      }
    }
  }

  private fun ui(block: () -> Unit) {
    main.post {
      try {
        block()
      } catch (_: Exception) {}
    }
  }

  private fun startActivitySafe(intent: Intent): Boolean {
    return try {
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      ctx.startActivity(intent)
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun forResult(intent: Intent, onResult: (Int, Intent?) -> Unit): Boolean {
    val activity = ctx.currentActivity ?: return false
    val code = nextRequest++
    pending[code] = onResult
    return try {
      activity.startActivityForResult(intent, code)
      true
    } catch (e: Exception) {
      pending.remove(code)
      false
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    pending.remove(requestCode)?.invoke(resultCode, data)
  }

  override fun onNewIntent(intent: Intent) {}

  // ------------------------------------------------------------ persistence

  private val stateFile get() = File(ctx.filesDir, "state.json")

  override fun loadState(): String = try {
    if (stateFile.exists()) stateFile.readText() else ""
  } catch (_: Exception) {
    ""
  }

  override fun saveState(json: String) {
    io.execute {
      try {
        val tmp = File(ctx.filesDir, "state.json.tmp")
        tmp.writeText(json)
        tmp.renameTo(stateFile)
      } catch (_: Exception) {}
    }
  }

  // ------------------------------------------------------------------- apps

  override fun getApps(optionsJson: String, promise: Promise) = bg(promise) {
    apps.list(JSONObject(optionsJson.ifEmpty { "{}" })).toString()
  }

  override fun launchApp(key: String, promise: Promise) {
    ui { promise.resolve(apps.launch(key)) }
  }

  override fun openAppInfo(key: String) = ui { apps.openInfo(key) }

  override fun uninstallApp(pkg: String) {
    startActivitySafe(Intent(Intent.ACTION_DELETE, Uri.parse("package:$pkg")))
  }

  override fun getShortcuts(key: String, promise: Promise) = bg(promise) {
    apps.shortcuts(key).toString()
  }

  override fun launchShortcut(pkg: String, id: String, promise: Promise) {
    ui { promise.resolve(apps.startShortcut(pkg, id)) }
  }

  override fun getIconPacks(promise: Promise) = bg(promise) {
    IconPack.list(ctx, ctx.cacheDir).toString()
  }

  override fun processCustomIcon(source: String, shape: String, promise: Promise) = bg(promise) {
    val bmp = ImageLoader.load(ctx, source, 512)
    val out = IconFactory.fromPicture(bmp, shape)
    val f = File(ctx.filesDir, "custom/${UUID.randomUUID()}.png")
    IconFactory.save(out, f)
    "file://" + f.absolutePath
  }

  override fun pickImage(promise: Promise) {
    val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      Intent(MediaStore.ACTION_PICK_IMAGES)
    } else {
      Intent(Intent.ACTION_GET_CONTENT).apply {
        type = "image/*"
        addCategory(Intent.CATEGORY_OPENABLE)
      }
    }
    val ok = forResult(intent) { code, data ->
      promise.resolve(if (code == Activity.RESULT_OK) data?.data?.toString() ?: "" else "")
    }
    if (!ok) promise.resolve("")
  }

  // ---------------------------------------------------------- system / look

  override fun getMaterialColors(): String {
    val o = JSONObject()
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val tones = intArrayOf(0, 10, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000)
        fun palette(name: String): JSONArray {
          val arr = JSONArray()
          for (t in tones) {
            val id = ctx.resources.getIdentifier("system_${name}_$t", "color", "android")
            if (id != 0) arr.put(String.format("#%06x", 0xFFFFFF and ContextCompat.getColor(ctx, id)))
          }
          return arr
        }
        o.put("accent1", palette("accent1"))
        o.put("accent2", palette("accent2"))
        o.put("accent3", palette("accent3"))
        o.put("neutral1", palette("neutral1"))
        o.put("neutral2", palette("neutral2"))
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
        val colors: WallpaperColors? =
            WallpaperManager.getInstance(ctx).getWallpaperColors(WallpaperManager.FLAG_SYSTEM)
        if (colors != null) {
          o.put("primary", String.format("#%06x", 0xFFFFFF and colors.primaryColor.toArgb()))
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            o.put("darkText", (colors.colorHints and WallpaperColors.HINT_SUPPORTS_DARK_TEXT) != 0)
          }
        }
      }
    } catch (_: Exception) {}
    return o.toString()
  }

  override fun getSystemInfo(): String {
    val o = JSONObject()
    try {
      val battery = ctx.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
      if (battery != null) {
        val level = battery.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
        val scale = battery.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
        val status = battery.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
        o.put("battery", if (level >= 0) level * 100 / scale else -1)
        o.put("charging",
            status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL)
      }
      Upcoming.addTo(ctx, o)
      o.put("defaultLauncher", isDefaultLauncher())
      o.put("sdk", Build.VERSION.SDK_INT)
      o.put("accessibility", isAccessibilityEnabled())
      o.put("notificationAccess", isNotificationAccessEnabled())
      o.put("contacts",
          ContextCompat.checkSelfPermission(ctx, android.Manifest.permission.READ_CONTACTS) ==
              PackageManager.PERMISSION_GRANTED)
    } catch (_: Exception) {}
    return o.toString()
  }

  override fun setWallpaperBlur(radius: Double) = ui {
    val activity = ctx.currentActivity ?: return@ui
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return@ui
    val wm = activity.getSystemService(WindowManager::class.java)
    if (!wm.isCrossWindowBlurEnabled) return@ui
    val window = activity.window
    val r = radius.toInt()
    if (r > 0) {
      window.addFlags(WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
      window.attributes = window.attributes.apply { blurBehindRadius = r }
    } else {
      window.clearFlags(WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
    }
  }

  override fun setWallpaperFromSource(source: String, target: String, promise: Promise) = bg(promise) {
    Wallpapers.setFromSource(ctx, source, target)
    main.post { LancherEvents.emit("wallpaperChanged") }
    true
  }

  override fun setWallpaperGradient(colorsJson: String, angle: Double, target: String, promise: Promise) = bg(promise) {
    val arr = JSONArray(colorsJson)
    val colors = IntArray(arr.length()) { Color.parseColor(arr.getString(it)) }
    if (colors.isEmpty()) throw IllegalArgumentException("No colours given")
    Wallpapers.setGradient(ctx, colors, angle, target)
    main.post { LancherEvents.emit("wallpaperChanged") }
    true
  }

  override fun openSystem(kind: String) {
    val intent: Intent = when (kind) {
      "wallpaperPicker" -> Intent.createChooser(Intent(Intent.ACTION_SET_WALLPAPER), "Wallpaper")
      "homeSettings" -> {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && !isDefaultLauncher()) {
          val rm = ctx.getSystemService(RoleManager::class.java)
          if (rm.isRoleAvailable(RoleManager.ROLE_HOME)) {
            val asked = System.currentTimeMillis()
            if (forResult(rm.createRequestRoleIntent(RoleManager.ROLE_HOME)) { _, _ ->
                  LancherEvents.emit("systemChanged")
                  // Some phones answer "no" at once without asking (after earlier refusals, or
                  // on skins that skip the dialog). Then go to the Home app settings page.
                  if (!isDefaultLauncher() && System.currentTimeMillis() - asked < 1500) {
                    openHomeSettingsPage()
                  }
                }) return
          }
        }
        openHomeSettingsPage()
        return
      }
      "homeSettingsPage" -> {
        openHomeSettingsPage()
        return
      }
      "installSources" ->
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
              Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${ctx.packageName}"))
          else Intent(Settings.ACTION_SECURITY_SETTINGS)
      "accessibility" -> Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
      "notificationAccess" -> Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
      "alarms" -> Intent(AlarmClock.ACTION_SHOW_ALARMS)
      "calendar" -> Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_APP_CALENDAR)
      "settings" -> Intent(Settings.ACTION_SETTINGS)
      "wifi" -> Intent(Settings.ACTION_WIFI_SETTINGS)
      "bluetooth" -> Intent(Settings.ACTION_BLUETOOTH_SETTINGS)
      "battery" -> Intent(Intent.ACTION_POWER_USAGE_SUMMARY)
      "display" -> Intent(Settings.ACTION_DISPLAY_SETTINGS)
      "sound" -> Intent(Settings.ACTION_SOUND_SETTINGS)
      "apps" -> Intent(Settings.ACTION_APPLICATION_SETTINGS)
      "location" -> Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)
      "storage" -> Intent(Settings.ACTION_INTERNAL_STORAGE_SETTINGS)
      "network" -> Intent(Settings.ACTION_WIRELESS_SETTINGS)
      "airplane" -> Intent(Settings.ACTION_AIRPLANE_MODE_SETTINGS)
      "security" -> Intent(Settings.ACTION_SECURITY_SETTINGS)
      "date" -> Intent(Settings.ACTION_DATE_SETTINGS)
      "language" -> Intent(Settings.ACTION_LOCALE_SETTINGS)
      "developer" -> Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS)
      "nfc" -> Intent(Settings.ACTION_NFC_SETTINGS)
      "privacy" -> Intent(Settings.ACTION_PRIVACY_SETTINGS)
      "accounts" -> Intent(Settings.ACTION_SYNC_SETTINGS)
      "notifications" ->
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
              Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                  .putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
          else Intent(Settings.ACTION_SETTINGS)
      "lancherInfo" ->
          Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${ctx.packageName}"))
      else -> return
    }
    if (!startActivitySafe(intent)) startActivitySafe(Intent(Settings.ACTION_SETTINGS))
  }

  /** One event in the calendar app; without its id (no permission), the day of `begin`. */
  override fun openCalendarEvent(eventId: Double, begin: Double, end: Double) {
    val id = eventId.toLong()
    val uri =
        if (id > 0) ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, id)
        else ContentUris.appendId(CalendarContract.CONTENT_URI.buildUpon().appendPath("time"), begin.toLong()).build()
    val intent = Intent(Intent.ACTION_VIEW, uri)
        .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, begin.toLong())
        .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, end.toLong())
    if (!startActivitySafe(intent)) openSystem("calendar")
  }

  /** The system page where the home app is picked; its name and place differ between phones. */
  private fun openHomeSettingsPage() {
    val tries = listOf(
        Intent(Settings.ACTION_HOME_SETTINGS),
        Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS),
        Intent(Settings.ACTION_SETTINGS))
    for (i in tries) if (startActivitySafe(i)) return
  }

  // ------------------------------------------------------------- updates

  override fun getBuildInfo(): String = Updater.buildInfo(ctx).toString()

  override fun canInstallUpdates(): Boolean = Updater.canInstall(ctx)

  override fun downloadUpdate(url: String, sha256: String, promise: Promise) {
    Thread {
      try {
        val (_, info) = Updater.download(ctx, url, sha256) { done, total ->
          LancherEvents.emit(
              "updateProgress", JSONObject().put("done", done).put("total", total).toString())
        }
        promise.resolve(info.toString())
      } catch (e: Exception) {
        promise.reject("E_UPDATE", e.message ?: e.toString(), e)
      }
    }.apply { name = "lancher-update" }.start()
  }

  override fun installUpdate(path: String, promise: Promise) = bg(promise) {
    val file = File(path)
    val dir = File(ctx.cacheDir, "update").canonicalFile
    if (!file.exists() || file.canonicalFile.parentFile != dir) {
      throw IllegalArgumentException("Download the update first")
    }
    Updater.install(ctx, file)
    true
  }

  override fun continueUpdate(): Boolean {
    val confirm = Updater.pendingConfirm ?: return false
    val activity = ctx.currentActivity
    return try {
      if (activity != null) activity.startActivity(confirm) else ctx.startActivity(confirm)
      true
    } catch (_: Exception) {
      false
    }
  }

  override fun isDefaultLauncher(): Boolean {
    val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
    val info = ctx.packageManager.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)
    return info?.activityInfo?.packageName == ctx.packageName
  }

  override fun haptic(kind: String) = ui {
    val view = ctx.currentActivity?.window?.decorView ?: return@ui
    val c = when (kind) {
      "long" -> HapticFeedbackConstants.LONG_PRESS
      "tick" -> HapticFeedbackConstants.CLOCK_TICK
      "confirm" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) HapticFeedbackConstants.CONFIRM
      else HapticFeedbackConstants.VIRTUAL_KEY
      else -> HapticFeedbackConstants.VIRTUAL_KEY
    }
    view.performHapticFeedback(c)
  }

  override fun openUrl(url: String, promise: Promise) {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
    promise.resolve(startActivitySafe(intent))
  }

  // ------------------------------------------------- gestures / permissions

  override fun performAction(action: String, promise: Promise) = ui {
    if (GestureService.perform(action)) {
      promise.resolve(true)
      return@ui
    }
    // Fallback without the accessibility service for the notification shade.
    if (action == "notifications" || action == "quickSettings") {
      try {
        @Suppress("WrongConstant")
        val sbm = ctx.getSystemService("statusbar")
        val cls = Class.forName("android.app.StatusBarManager")
        val m = cls.getMethod(if (action == "notifications") "expandNotificationsPanel" else "expandSettingsPanel")
        m.invoke(sbm)
        promise.resolve(true)
        return@ui
      } catch (_: Exception) {}
    }
    promise.resolve(false)
  }

  override fun isAccessibilityEnabled(): Boolean {
    if (GestureService.instance != null) return true
    val enabled = Settings.Secure.getString(
        ctx.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
    val me = ComponentName(ctx, GestureService::class.java).flattenToString()
    return enabled.split(':').any { it.equals(me, ignoreCase = true) }
  }

  override fun isNotificationAccessEnabled(): Boolean =
      NotificationManagerCompat.getEnabledListenerPackages(ctx).contains(ctx.packageName)

  override fun authenticate(title: String, promise: Promise) = ui {
    val activity = ctx.currentActivity as? FragmentActivity
    if (activity == null) {
      promise.resolve(false)
      return@ui
    }
    val authenticators =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R)
            BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL
        else BiometricManager.Authenticators.BIOMETRIC_WEAK
    val can = BiometricManager.from(ctx).canAuthenticate(authenticators)
    if (can != BiometricManager.BIOMETRIC_SUCCESS) {
      // No fingerprint or screen lock on this phone: nothing to check against.
      promise.resolve(can == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED ||
          can == BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE)
      return@ui
    }
    var done = false
    val prompt = BiometricPrompt(activity, ContextCompat.getMainExecutor(ctx),
        object : BiometricPrompt.AuthenticationCallback() {
          override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
            if (!done) {
              done = true
              promise.resolve(true)
            }
          }

          override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
            if (!done) {
              done = true
              promise.resolve(false)
            }
          }
        })
    val info = BiometricPrompt.PromptInfo.Builder().setTitle(title)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      info.setAllowedAuthenticators(authenticators)
    } else {
      info.setNegativeButtonText("Cancel")
    }
    prompt.authenticate(info.build())
  }

  // ----------------------------------------------------------------- search

  override fun searchContacts(query: String, promise: Promise) = bg(promise) {
    val arr = JSONArray()
    if (ContextCompat.checkSelfPermission(ctx, android.Manifest.permission.READ_CONTACTS) !=
        PackageManager.PERMISSION_GRANTED || query.isBlank()) return@bg arr.toString()
    val uri = ContactsContract.CommonDataKinds.Phone.CONTENT_URI
    val proj = arrayOf(
        ContactsContract.CommonDataKinds.Phone.CONTACT_ID,
        ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
        ContactsContract.CommonDataKinds.Phone.NUMBER,
        ContactsContract.CommonDataKinds.Phone.PHOTO_THUMBNAIL_URI)
    val digits = query.filter { it.isDigit() }
    val sel = if (digits.length >= 3)
      "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} LIKE ? OR ${ContactsContract.CommonDataKinds.Phone.NUMBER} LIKE ?"
    else "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} LIKE ?"
    val args = if (digits.length >= 3) arrayOf("%$query%", "%$digits%") else arrayOf("%$query%")
    val seen = HashSet<String>()
    ctx.contentResolver.query(uri, proj, sel, args,
        "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} ASC")?.use { c ->
      while (c.moveToNext() && arr.length() < 6) {
        val id = c.getString(0)
        if (!seen.add(id)) continue
        val o = JSONObject()
        o.put("id", id)
        o.put("name", c.getString(1) ?: "")
        o.put("number", c.getString(2) ?: "")
        c.getString(3)?.let { o.put("photo", it) }
        arr.put(o)
      }
    }
    arr.toString()
  }

  // ----------------------------------------------------------------- badges

  override fun getBadges(): String = BadgeService.json()

  // ------------------------------------------------- notifications in the menu

  override fun getNotifications(pkg: String, promise: Promise) = bg(promise) {
    if (!isNotificationAccessEnabled()) {
      JSONObject().put("access", false).put("items", JSONArray()).toString()
    } else {
      NotificationHub.reconnect(ctx)
      NotificationHub.forPackage(ctx, pkg).put("access", true).toString()
    }
  }

  override fun notificationAction(key: String, index: Double, text: String?, promise: Promise) = bg(promise) {
    NotificationHub.act(ctx, key, index.toInt(), text)
  }

  override fun openNotification(key: String): Boolean = NotificationHub.open(ctx, key)

  override fun dismissNotification(key: String): Boolean = NotificationHub.dismiss(key)

  // ------------------------------------------------------------------ media

  override fun getMedia(): String {
    // The listener may not be running yet after a restart or a new permission.
    if (isNotificationAccessEnabled()) NotificationHub.reconnect(ctx)
    return MediaHub.snapshot()
  }

  override fun mediaControl(action: String, value: Double): Boolean = MediaHub.control(ctx, action, value)

  // ---------------------------------------------------------------- widgets

  override fun getWidgetProviders(promise: Promise) = bg(promise) {
    WidgetHostHolder.providers(ctx).toString()
  }

  override fun addWidget(provider: String, promise: Promise) = ui {
    val comp = ComponentName.unflattenFromString(provider)
    val activity = ctx.currentActivity
    if (comp == null || activity == null) {
      promise.resolve(-1.0)
      return@ui
    }
    val host = WidgetHostHolder.get(ctx)
    val mgr = AppWidgetManager.getInstance(ctx)
    val id = host.allocateAppWidgetId()
    val fail = {
      host.deleteAppWidgetId(id)
      promise.resolve(-1.0)
    }
    val configure = configure@{
      val info = mgr.getAppWidgetInfo(id)
      if (info?.configure == null) {
        promise.resolve(id.toDouble())
        return@configure
      }
      val code = nextRequest++
      pending[code] = { result, _ -> if (result == Activity.RESULT_OK) promise.resolve(id.toDouble()) else fail() }
      try {
        host.startAppWidgetConfigureActivityForResult(activity, id, 0, code, null)
      } catch (_: Exception) {
        pending.remove(code)
        // Some widgets work fine without their setup screen.
        promise.resolve(id.toDouble())
      }
    }
    if (mgr.bindAppWidgetIdIfAllowed(id, comp)) {
      configure()
    } else {
      val bind = Intent(AppWidgetManager.ACTION_APPWIDGET_BIND)
          .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
          .putExtra(AppWidgetManager.EXTRA_APPWIDGET_PROVIDER, comp)
      val ok = forResult(bind) { result, _ -> if (result == Activity.RESULT_OK) configure() else fail() }
      if (!ok) fail()
    }
  }

  override fun removeWidget(id: Double) {
    try {
      WidgetHostHolder.get(ctx).deleteAppWidgetId(id.toInt())
    } catch (_: Exception) {}
  }

  // ----------------------------------------------------------------- backup

  override fun exportBackup(fileName: String, json: String, promise: Promise) = bg(promise) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      val values = ContentValues().apply {
        put(MediaStore.Downloads.DISPLAY_NAME, fileName)
        put(MediaStore.Downloads.MIME_TYPE, "application/json")
        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Lancher")
      }
      val uri = ctx.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
          ?: throw IllegalStateException("Could not create the file")
      ctx.contentResolver.openOutputStream(uri)!!.use { it.write(json.toByteArray()) }
      "Download/Lancher/$fileName"
    } else {
      @Suppress("DEPRECATION")
      val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Lancher")
      dir.mkdirs()
      File(dir, fileName).writeText(json)
      "Download/Lancher/$fileName"
    }
  }

  override fun importBackup(promise: Promise) {
    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = "*/*"
    }
    val ok = forResult(intent) { code, data ->
      val uri = data?.data
      if (code != Activity.RESULT_OK || uri == null) {
        promise.resolve("")
      } else {
        work.execute {
          try {
            val text = ctx.contentResolver.openInputStream(uri)!!.use { it.readBytes().toString(Charsets.UTF_8) }
            promise.resolve(text)
          } catch (e: Exception) {
            promise.reject("E_IMPORT", e.message ?: "Could not read the file", e)
          }
        }
      }
    }
    if (!ok) promise.resolve("")
  }

  // ------------------------------------------------------- Termux actions

  /** Runs ~/.lancher/actions/<name>.sh in Termux; resolves with the result as JSON. */
  override fun runTermuxAction(name: String, promise: Promise) = ui {
    val reply = { r: JSONObject -> promise.resolve(r.toString()) }
    if (!TermuxRunner.NAME.matches(name)) {
      reply(TermuxRunner.failure("An action name is letters, digits, - and _ only"))
      return@ui
    }
    if (!TermuxRunner.installed(ctx)) {
      reply(TermuxRunner.failure("Termux isn't installed"))
      return@ui
    }
    if (TermuxRunner.allowed(ctx)) {
      TermuxRunner.run(ctx, name, reply)
      return@ui
    }
    // Android asks the user once: "Allow Lancher to run commands in Termux environment?"
    val activity = ctx.currentActivity as? PermissionAwareActivity
    if (activity == null) {
      reply(TermuxRunner.failure("Open Lancher and try again, to allow it to run Termux commands"))
      return@ui
    }
    val code = nextRequest++
    activity.requestPermissions(arrayOf(TermuxRunner.PERMISSION), code, PermissionListener { requestCode, _, results ->
      if (requestCode != code) return@PermissionListener false
      if (results.isNotEmpty() && results[0] == PackageManager.PERMISSION_GRANTED) {
        TermuxRunner.run(ctx, name, reply)
      } else {
        reply(TermuxRunner.failure("Lancher isn't allowed to run Termux commands (Android › Apps › Lancher › Permissions)"))
      }
      true
    })
  }

  override fun canRunTermux(): String = JSONObject()
      .put("installed", TermuxRunner.installed(ctx))
      .put("allowed", TermuxRunner.allowed(ctx))
      .toString()

  // ----------------------------------------------------------- Claude bridge

  override fun setBridgeConfig(enabled: Boolean, token: String) {
    ctx.getSharedPreferences("bridge", Context.MODE_PRIVATE).edit()
        .putBoolean("enabled", enabled)
        .putString("token", token)
        .apply()
    LocalEndpoint.apply(ctx, enabled, token)
  }

  /** Rewrites the files Claude reads the endpoint and token from; asks for Termux access if needed. */
  override fun writeBridgeFiles(promise: Promise) = ui {
    val finish = {
      promise.resolve(BridgeFiles.write(ctx, LocalEndpoint.currentToken(), force = true).toString())
    }
    try {
      if (LocalEndpoint.currentToken().isEmpty()) {
        promise.resolve(JSONObject().put("error", "Turn the bridge on first").toString())
        return@ui
      }
      val activity = ctx.currentActivity as? PermissionAwareActivity
      if (!TermuxRunner.installed(ctx) || TermuxRunner.allowed(ctx) || activity == null) {
        finish()
        return@ui
      }
      val code = nextRequest++
      activity.requestPermissions(arrayOf(TermuxRunner.PERMISSION), code, PermissionListener { requestCode, _, _ ->
        if (requestCode != code) return@PermissionListener false
        finish()
        true
      })
    } catch (e: Exception) {
      promise.resolve(JSONObject().put("error", e.message ?: "Could not write the files").toString())
    }
  }

  // ------------------------------------------------- safety backups (bridge)

  private fun backupDir(): File = File(ctx.filesDir, "backups").apply { mkdirs() }

  private fun backupFiles(): List<File> =
      backupDir().listFiles { f -> f.name.startsWith("auto-") && f.name.endsWith(".json") }
          ?.sortedByDescending { it.name } ?: emptyList()

  /** Saves a copy of the layout before a command that throws part of it away; keeps the last 20. */
  override fun saveAutoBackup(tag: String, json: String, promise: Promise) = bg(promise) {
    val newest = backupFiles().firstOrNull()
    if (newest != null && newest.readText() == json) {
      newest.name
    } else {
      val safe = tag.replace(Regex("[^A-Za-z0-9_-]"), "").take(30)
      val stamp = java.text.SimpleDateFormat("yyyyMMdd-HHmmss", java.util.Locale.US).format(java.util.Date())
      var file = File(backupDir(), "auto-$stamp-$safe.json")
      var n = 2
      while (file.exists()) file = File(backupDir(), "auto-$stamp-$safe-${n++}.json")
      file.writeText(json)
      backupFiles().drop(20).forEach { it.delete() }
      file.name
    }
  }

  override fun listAutoBackups(promise: Promise) = bg(promise) {
    val out = JSONArray()
    backupFiles().forEach {
      out.put(JSONObject().put("name", it.name).put("size", it.length()).put("time", it.lastModified()))
    }
    out.toString()
  }

  override fun readAutoBackup(name: String, promise: Promise) = bg(promise) {
    if (!Regex("auto-[A-Za-z0-9_-]+\\.json").matches(name)) throw IllegalArgumentException("Not a backup name")
    val f = File(backupDir(), name)
    if (!f.exists()) throw IllegalArgumentException("No backup called $name")
    f.readText()
  }

  override fun bridgeRespond(requestId: String, json: String) = BridgeHub.respond(requestId, json)

  companion object {
    const val NAME = NativeLancherSpec.NAME
  }
}
