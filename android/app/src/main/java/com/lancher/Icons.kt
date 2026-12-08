package com.lancher

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Resources
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import android.graphics.drawable.AdaptiveIconDrawable
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import org.xmlpull.v1.XmlPullParser
import org.xmlpull.v1.XmlPullParserFactory
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest

/** Renders launcher icons into bitmaps, in the shape the user picked. */
object IconFactory {
  const val SIZE = 192

  fun shapePath(shape: String, s: Float): Path? {
    val p = Path()
    when (shape) {
      "circle" -> p.addCircle(s / 2, s / 2, s / 2, Path.Direction.CW)
      "square" -> p.addRect(0f, 0f, s, s, Path.Direction.CW)
      "rounded" -> p.addRoundRect(RectF(0f, 0f, s, s), s * 0.24f, s * 0.24f, Path.Direction.CW)
      "squircle" -> {
        // Smooth "continuous corner" superellipse approximation.
        val k = s * 0.04f
        p.moveTo(0f, s / 2)
        p.cubicTo(0f, k, k, 0f, s / 2, 0f)
        p.cubicTo(s - k, 0f, s, k, s, s / 2)
        p.cubicTo(s, s - k, s - k, s, s / 2, s)
        p.cubicTo(k, s, 0f, s - k, 0f, s / 2)
        p.close()
      }
      "teardrop" -> {
        val r = s / 2
        val small = s * 0.12f
        p.addRoundRect(
            RectF(0f, 0f, s, s),
            floatArrayOf(r, r, r, r, small, small, r, r),
            Path.Direction.CW)
      }
      else -> return null
    }
    return p
  }

  fun render(drawable: Drawable, shape: String, size: Int = SIZE): Bitmap {
    val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bmp)
    val path = shapePath(shape, size.toFloat())
    if (path != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
        drawable is AdaptiveIconDrawable) {
      // Draw the adaptive layers ourselves and clip them to the chosen shape.
      canvas.save()
      canvas.clipPath(path)
      val pad = size / 4
      drawable.background?.let {
        it.setBounds(-pad, -pad, size + pad, size + pad)
        it.draw(canvas)
      } ?: canvas.drawColor(Color.WHITE)
      drawable.foreground?.let {
        it.setBounds(-pad, -pad, size + pad, size + pad)
        it.draw(canvas)
      }
      canvas.restore()
    } else {
      drawable.setBounds(0, 0, size, size)
      drawable.draw(canvas)
    }
    return bmp
  }

  /** Crops any picture to a square and masks it with the icon shape. */
  fun fromPicture(src: Bitmap, shape: String, size: Int = SIZE): Bitmap {
    val side = minOf(src.width, src.height)
    val x = (src.width - side) / 2
    val y = (src.height - side) / 2
    val square = Bitmap.createBitmap(src, x, y, side, side)
    val scaled = Bitmap.createScaledBitmap(square, size, size, true)
    val out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(out)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    val path = shapePath(if (shape == "system") "squircle" else shape, size.toFloat())!!
    canvas.drawPath(path, paint)
    paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
    canvas.drawBitmap(scaled, 0f, 0f, paint)
    return out
  }

  fun save(bmp: Bitmap, file: File) {
    file.parentFile?.mkdirs()
    FileOutputStream(file).use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
  }

  fun hash(vararg parts: Any?): String {
    val md = MessageDigest.getInstance("SHA-1")
    md.update(parts.joinToString("|").toByteArray())
    return md.digest().joinToString("") { "%02x".format(it) }.substring(0, 20)
  }

  fun toBitmap(d: Drawable): Bitmap {
    if (d is BitmapDrawable && d.bitmap != null) return d.bitmap
    val w = if (d.intrinsicWidth > 0) d.intrinsicWidth else SIZE
    val h = if (d.intrinsicHeight > 0) d.intrinsicHeight else SIZE
    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    d.setBounds(0, 0, w, h)
    d.draw(c)
    return bmp
  }
}

/**
 * Works out which colour families an icon "looks like", so apps can be found
 * by roughly picking a colour (red, blue, white...).
 */
object ColorAnalyzer {
  data class Result(val hex: String, val families: List<String>)

  fun analyze(src: Bitmap): Result {
    val bmp = Bitmap.createScaledBitmap(src, 40, 40, true)
    val weights = HashMap<String, Double>()
    val sums = HashMap<String, DoubleArray>()
    val hsv = FloatArray(3)
    var total = 0.0
    for (y in 0 until bmp.height) for (x in 0 until bmp.width) {
      val c = bmp.getPixel(x, y)
      if (Color.alpha(c) < 140) continue
      Color.colorToHSV(c, hsv)
      val h = hsv[0]
      val s = hsv[1]
      val v = hsv[2]
      val family: String
      var w = 1.0
      if (v < 0.2f) {
        family = "black"
      } else if (s < 0.2f) {
        family = when {
          v > 0.85f -> "white"
          v < 0.32f -> "black"
          else -> "gray"
        }
        w = 0.85
      } else {
        family = when {
          h >= 12 && h < 45 && v < 0.6f -> "brown"
          h < 12 || h >= 345 -> "red"
          h < 40 -> "orange"
          h < 66 -> "yellow"
          h < 160 -> "green"
          h < 196 -> "teal"
          h < 256 -> "blue"
          h < 290 -> "purple"
          else -> "pink"
        }
        // Saturated pixels are what people notice first.
        w = 0.8 + s * 0.8
      }
      weights[family] = (weights[family] ?: 0.0) + w
      val sum = sums.getOrPut(family) { DoubleArray(4) }
      sum[0] += Color.red(c).toDouble()
      sum[1] += Color.green(c).toDouble()
      sum[2] += Color.blue(c).toDouble()
      sum[3] += 1.0
      total += w
    }
    if (total == 0.0) return Result("#888888", listOf("gray"))
    val sorted = weights.entries.sortedByDescending { it.value }
    val families = ArrayList<String>()
    for ((i, e) in sorted.withIndex()) {
      val share = e.value / total
      if (i == 0 || (share >= 0.18 && families.size < 3)) families.add(e.key)
    }
    val top = sums[families[0]]!!
    val hex = String.format(
        "#%02x%02x%02x",
        (top[0] / top[3]).toInt(), (top[1] / top[3]).toInt(), (top[2] / top[3]).toInt())
    return Result(hex, families)
  }
}

/** An installed icon pack (ADW / Nova / Go format), mapping components to drawables. */
class IconPack(private val context: Context, val packageName: String) {
  private val res: Resources = context.packageManager.getResourcesForApplication(packageName)
  private val byComponent = HashMap<String, String>()
  private val byPackage = HashMap<String, String>()

  init {
    load()
  }

  private fun load() {
    var parser: XmlPullParser? = null
    val id = res.getIdentifier("appfilter", "xml", packageName)
    if (id != 0) {
      parser = res.getXml(id)
    } else {
      try {
        val stream = res.assets.open("appfilter.xml")
        parser = XmlPullParserFactory.newInstance().newPullParser()
        parser.setInput(stream, "UTF-8")
      } catch (_: Exception) {}
    }
    if (parser == null) return
    var event = parser.eventType
    while (event != XmlPullParser.END_DOCUMENT) {
      if (event == XmlPullParser.START_TAG && parser.name == "item") {
        val comp = parser.getAttributeValue(null, "component")
        val drawable = parser.getAttributeValue(null, "drawable")
        if (comp != null && drawable != null && comp.startsWith("ComponentInfo{")) {
          val flat = comp.removePrefix("ComponentInfo{").removeSuffix("}")
          byComponent[flat] = drawable
          val pkg = flat.substringBefore('/')
          if (!byPackage.containsKey(pkg)) byPackage[pkg] = drawable
        }
      }
      event = parser.next()
    }
  }

  fun drawableFor(pkg: String, cls: String): Drawable? {
    val name = byComponent["$pkg/$cls"] ?: byPackage[pkg] ?: return null
    val id = res.getIdentifier(name, "drawable", packageName)
    if (id == 0) return null
    return try {
      @Suppress("DEPRECATION")
      res.getDrawable(id, null)
    } catch (_: Exception) {
      null
    }
  }

  companion object {
    private val ACTIONS = listOf(
        "org.adw.launcher.THEMES",
        "com.novalauncher.THEME",
        "com.teslacoilsw.launcher.THEME",
        "com.gau.go.launcherex.theme",
        "com.anddoes.launcher.THEME",
        "com.fede.launcher.THEME_ICONPACK",
        "net.oneplus.launcher.icons.ACTION_PICK_ICON",
    )

    private var cached: IconPack? = null

    fun get(context: Context, pkg: String?): IconPack? {
      if (pkg.isNullOrEmpty()) return null
      cached?.let { if (it.packageName == pkg) return it }
      return try {
        IconPack(context, pkg).also { cached = it }
      } catch (_: Exception) {
        null
      }
    }

    fun list(context: Context, cacheDir: File): JSONArray {
      val pm = context.packageManager
      val seen = LinkedHashMap<String, JSONObject>()
      for (action in ACTIONS) {
        val infos = try {
          pm.queryIntentActivities(Intent(action), PackageManager.GET_META_DATA)
        } catch (_: Exception) {
          emptyList()
        }
        for (ri in infos) {
          val pkg = ri.activityInfo.packageName
          if (seen.containsKey(pkg)) continue
          val o = JSONObject()
          o.put("pkg", pkg)
          o.put("label", ri.loadLabel(pm).toString())
          try {
            val icon = pm.getApplicationIcon(pkg)
            val f = File(cacheDir, "packs/${IconFactory.hash(pkg)}.png")
            if (!f.exists()) IconFactory.save(IconFactory.render(icon, "system", 128), f)
            o.put("icon", "file://" + f.absolutePath)
          } catch (_: Exception) {}
          seen[pkg] = o
        }
      }
      val arr = JSONArray()
      seen.values.forEach { arr.put(it) }
      return arr
    }
  }
}
