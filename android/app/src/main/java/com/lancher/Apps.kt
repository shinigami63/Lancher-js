package com.lancher

import android.content.ComponentName
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.LauncherApps
import android.content.pm.ShortcutInfo
import android.os.Build
import android.os.Process
import android.os.UserHandle
import android.os.UserManager
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Lists launchable apps with cached, shaped icons and colour info.
 *
 * An app key is "package/activity" for the main profile, or
 * "package/activity#serial" for apps in a work profile.
 */
class AppRepository(private val context: Context) {
  private val launcherApps = context.getSystemService(LauncherApps::class.java)
  private val userManager = context.getSystemService(UserManager::class.java)
  private val iconDir = File(context.filesDir, "icons")

  data class Target(val component: ComponentName, val user: UserHandle)

  fun parseKey(key: String): Target? {
    val main = key.substringBefore('#')
    val serial = if (key.contains('#')) key.substringAfter('#').toLongOrNull() else null
    val comp = ComponentName.unflattenFromString(main)
        ?: context.packageManager.getLaunchIntentForPackage(main)?.component
        ?: return null
    val user = if (serial != null) userManager.getUserForSerialNumber(serial) ?: return null
    else Process.myUserHandle()
    return Target(comp, user)
  }

  private fun keyFor(comp: ComponentName, user: UserHandle): String {
    val base = "${comp.packageName}/${comp.className}"
    return if (user == Process.myUserHandle()) base
    else base + "#" + userManager.getSerialNumberForUser(user)
  }

  fun list(options: JSONObject): JSONArray {
    val shape = options.optString("shape", "system")
    val packName = options.optString("iconPack", "")
    val pack = IconPack.get(context, packName)
    val density = context.resources.displayMetrics.densityDpi
    val out = JSONArray()
    val keep = HashSet<String>()
    for (user in launcherApps.profiles) {
      val activities = try {
        launcherApps.getActivityList(null, user)
      } catch (_: Exception) {
        emptyList()
      }
      for (info in activities) {
        val comp = info.componentName
        if (comp.packageName == context.packageName) continue
        val key = keyFor(comp, user)
        val ai = info.applicationInfo
        val updated = try {
          context.packageManager.getPackageInfo(comp.packageName, 0).lastUpdateTime
        } catch (_: Exception) {
          0L
        }
        val installed = try {
          context.packageManager.getPackageInfo(comp.packageName, 0).firstInstallTime
        } catch (_: Exception) {
          0L
        }
        val name = IconFactory.hash(key, updated, packName, shape, "v2")
        val file = File(iconDir, "$name.png")
        val meta = File(iconDir, "$name.json")
        keep.add(file.name)
        keep.add(meta.name)
        var hex = "#888888"
        var families = JSONArray().put("gray")
        try {
          if (!file.exists() || !meta.exists()) {
            val drawable = pack?.drawableFor(comp.packageName, comp.className)
                ?: info.getBadgedIcon(density)
                ?: info.getIcon(density)
            val bmp = IconFactory.render(drawable, if (pack != null && drawable !is android.graphics.drawable.AdaptiveIconDrawable) "system" else shape)
            IconFactory.save(bmp, file)
            val c = ColorAnalyzer.analyze(bmp)
            hex = c.hex
            families = JSONArray(c.families)
            meta.writeText(JSONObject().put("hex", hex).put("families", families).toString())
          } else {
            val m = JSONObject(meta.readText())
            hex = m.optString("hex", hex)
            families = m.optJSONArray("families") ?: families
          }
        } catch (_: Exception) {}

        val o = JSONObject()
        o.put("key", key)
        o.put("pkg", comp.packageName)
        o.put("activity", comp.className)
        o.put("label", info.label?.toString() ?: comp.packageName)
        o.put("icon", "file://" + file.absolutePath)
        o.put("color", hex)
        o.put("colors", families)
        o.put("sysCategory", sysCategory(ai))
        o.put("installed", installed)
        o.put("updated", updated)
        o.put("system", (ai.flags and ApplicationInfo.FLAG_SYSTEM) != 0)
        o.put("work", user != Process.myUserHandle())
        out.put(o)
      }
    }
    // Drop icons that belong to removed apps or old settings.
    iconDir.listFiles()?.forEach { if (!keep.contains(it.name)) it.delete() }
    return out
  }

  private fun sysCategory(ai: ApplicationInfo): String? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return null
    return when (ai.category) {
      ApplicationInfo.CATEGORY_GAME -> "game"
      ApplicationInfo.CATEGORY_AUDIO -> "audio"
      ApplicationInfo.CATEGORY_VIDEO -> "video"
      ApplicationInfo.CATEGORY_IMAGE -> "image"
      ApplicationInfo.CATEGORY_SOCIAL -> "social"
      ApplicationInfo.CATEGORY_NEWS -> "news"
      ApplicationInfo.CATEGORY_MAPS -> "maps"
      ApplicationInfo.CATEGORY_PRODUCTIVITY -> "productivity"
      ApplicationInfo.CATEGORY_ACCESSIBILITY -> "accessibility"
      else -> null
    }
  }

  fun launch(key: String): Boolean {
    val t = parseKey(key) ?: return false
    return try {
      launcherApps.startMainActivity(t.component, t.user, null, null)
      true
    } catch (_: Exception) {
      try {
        val intent = context.packageManager.getLaunchIntentForPackage(t.component.packageName)
            ?: return false
        intent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
        true
      } catch (_: Exception) {
        false
      }
    }
  }

  fun openInfo(key: String) {
    val t = parseKey(key) ?: return
    try {
      launcherApps.startAppDetailsActivity(t.component, t.user, null, null)
    } catch (_: Exception) {}
  }

  fun shortcuts(key: String): JSONArray {
    val out = JSONArray()
    val t = parseKey(key) ?: return out
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) return out
    if (!launcherApps.hasShortcutHostPermission()) return out
    val q = LauncherApps.ShortcutQuery()
    q.setPackage(t.component.packageName)
    q.setActivity(t.component)
    q.setQueryFlags(
        LauncherApps.ShortcutQuery.FLAG_MATCH_DYNAMIC or
            LauncherApps.ShortcutQuery.FLAG_MATCH_MANIFEST or
            LauncherApps.ShortcutQuery.FLAG_MATCH_PINNED)
    val list: List<ShortcutInfo> = try {
      launcherApps.getShortcuts(q, t.user) ?: emptyList()
    } catch (_: Exception) {
      emptyList()
    }
    val density = context.resources.displayMetrics.densityDpi
    for (s in list.filter { it.isEnabled }.sortedBy { it.rank }.take(6)) {
      val o = JSONObject()
      o.put("id", s.id)
      o.put("pkg", s.`package`)
      o.put("label", (s.shortLabel ?: s.longLabel ?: s.id).toString())
      try {
        val d = launcherApps.getShortcutIconDrawable(s, density)
        if (d != null) {
          val f = File(context.cacheDir, "shortcuts/${IconFactory.hash(key, s.id, s.lastChangedTimestamp)}.png")
          if (!f.exists()) IconFactory.save(IconFactory.render(d, "system", 128), f)
          o.put("icon", "file://" + f.absolutePath)
        }
      } catch (_: Exception) {}
      out.put(o)
    }
    return out
  }

  fun startShortcut(pkg: String, id: String): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) return false
    return try {
      launcherApps.startShortcut(pkg, id, null, null, Process.myUserHandle())
      true
    } catch (_: Exception) {
      false
    }
  }
}
