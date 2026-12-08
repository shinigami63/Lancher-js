package com.lancher

import android.app.WallpaperManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Shader
import android.net.Uri
import android.os.Build
import android.view.WindowManager
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin

object ImageLoader {
  /** Reads bytes from an http(s) URL, content:// or file:// URI, or a plain file path. */
  fun readBytes(context: Context, source: String): ByteArray {
    val stream: InputStream = when {
      source.startsWith("http://") || source.startsWith("https://") -> {
        val conn = URL(source).openConnection() as HttpURLConnection
        conn.connectTimeout = 15000
        conn.readTimeout = 30000
        conn.instanceFollowRedirects = true
        conn.setRequestProperty("User-Agent", "Lancher")
        conn.inputStream
      }
      source.startsWith("content://") ->
          context.contentResolver.openInputStream(Uri.parse(source))
              ?: throw IllegalArgumentException("Cannot open $source")
      source.startsWith("file://") -> File(Uri.parse(source).path!!).inputStream()
      else -> File(source).inputStream()
    }
    return stream.use {
      val out = ByteArrayOutputStream()
      it.copyTo(out)
      out.toByteArray()
    }
  }

  /** Decodes an image, downsampling so the longest side is about [maxSide]. */
  fun load(context: Context, source: String, maxSide: Int): Bitmap {
    val bytes = readBytes(context, source)
    // ImageDecoder turns camera photos the right way up, which BitmapFactory does not.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      return ImageDecoder.decodeBitmap(ImageDecoder.createSource(ByteBuffer.wrap(bytes))) { decoder, info, _ ->
        var sample = 1
        while (max(info.size.width, info.size.height) / (sample * 2) >= maxSide) sample *= 2
        decoder.setTargetSampleSize(sample)
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
      }
    }
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    var sample = 1
    while (max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= maxSide) sample *= 2
    val opts = BitmapFactory.Options().apply { inSampleSize = sample }
    return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
        ?: throw IllegalArgumentException("Not an image: $source")
  }
}

object Wallpapers {
  private fun which(target: String): Int = when (target) {
    "lock" -> WallpaperManager.FLAG_LOCK
    "both" -> WallpaperManager.FLAG_SYSTEM or WallpaperManager.FLAG_LOCK
    else -> WallpaperManager.FLAG_SYSTEM
  }

  private fun screenSize(context: Context): Pair<Int, Int> {
    val wm = context.getSystemService(WindowManager::class.java)
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val b = wm.maximumWindowMetrics.bounds
      Pair(b.width(), b.height())
    } else {
      val dm = android.util.DisplayMetrics()
      @Suppress("DEPRECATION")
      wm.defaultDisplay.getRealMetrics(dm)
      Pair(dm.widthPixels, dm.heightPixels)
    }
  }

  fun setFromSource(context: Context, source: String, target: String) {
    val (w, h) = screenSize(context)
    // Sharp enough for any crop, without holding a 50 MP photo at full size.
    val bmp = ImageLoader.load(context, source, max(w, h) * 3 / 2)
    WallpaperManager.getInstance(context).setBitmap(fit(bmp, w, h), null, true, which(target))
  }

  /**
   * Centre-crops and scales a picture to exactly the screen. At any other size the display has to
   * stretch it itself, which some phones do differently from one frame to the next.
   */
  private fun fit(src: Bitmap, w: Int, h: Int): Bitmap {
    if (src.width == w && src.height == h) return src
    val scale = max(w / src.width.toFloat(), h / src.height.toFloat())
    val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val matrix = Matrix().apply {
      setScale(scale, scale)
      postTranslate((w - src.width * scale) / 2, (h - src.height * scale) / 2)
    }
    Canvas(out).drawBitmap(src, matrix, Paint(Paint.FILTER_BITMAP_FLAG or Paint.DITHER_FLAG))
    return out
  }

  /** Builds a smooth gradient wallpaper with a soft glow, then sets it. */
  fun setGradient(context: Context, colors: IntArray, angleDeg: Double, target: String) {
    val (w, h) = screenSize(context)
    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bmp)
    val cols = if (colors.size == 1) intArrayOf(colors[0], darken(colors[0])) else colors
    val rad = Math.toRadians(angleDeg)
    val cx = w / 2f
    val cy = h / 2f
    val len = max(w, h) / 2f
    val dx = (cos(rad) * len).toFloat()
    val dy = (sin(rad) * len).toFloat()
    val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG)
    paint.shader = LinearGradient(cx - dx, cy - dy, cx + dx, cy + dy, cols, null, Shader.TileMode.CLAMP)
    canvas.drawRect(0f, 0f, w.toFloat(), h.toFloat(), paint)
    // Soft light glow in the upper area for depth.
    val glow = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG)
    glow.shader = RadialGradient(
        w * 0.3f, h * 0.22f, w * 0.9f,
        intArrayOf(Color.argb(60, 255, 255, 255), Color.TRANSPARENT), null, Shader.TileMode.CLAMP)
    canvas.drawRect(0f, 0f, w.toFloat(), h.toFloat(), glow)
    WallpaperManager.getInstance(context).setBitmap(bmp, null, true, which(target))
  }

  private fun darken(c: Int): Int {
    val hsv = FloatArray(3)
    Color.colorToHSV(c, hsv)
    hsv[2] *= 0.45f
    return Color.HSVToColor(hsv)
  }
}
