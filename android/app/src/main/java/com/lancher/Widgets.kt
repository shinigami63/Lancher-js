package com.lancher

import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetHostView
import android.appwidget.AppWidgetManager
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.widget.FrameLayout
import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.viewmanagers.LancherWidgetViewManagerDelegate
import com.facebook.react.viewmanagers.LancherWidgetViewManagerInterface
import java.io.File
import kotlin.math.abs
import org.json.JSONArray
import org.json.JSONObject

object WidgetHostHolder {
  private const val HOST_ID = 0x1A4C
  @Volatile private var host: AppWidgetHost? = null

  fun get(context: Context): AppWidgetHost =
      host ?: synchronized(this) {
        host ?: AppWidgetHost(context.applicationContext, HOST_ID).also { host = it }
      }

  fun providers(context: Context): JSONArray {
    val mgr = AppWidgetManager.getInstance(context)
    val pm = context.packageManager
    val density = context.resources.displayMetrics.densityDpi
    val arr = JSONArray()
    val list = try {
      mgr.installedProviders
    } catch (_: Exception) {
      emptyList()
    }
    for (info in list) {
      val o = JSONObject()
      val pkg = info.provider.packageName
      o.put("provider", info.provider.flattenToString())
      o.put("pkg", pkg)
      o.put("label", info.loadLabel(pm))
      o.put("app", try {
        pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
      } catch (_: Exception) {
        pkg
      })
      val dp = context.resources.displayMetrics.density
      o.put("minWidth", (info.minWidth / dp).toInt())
      o.put("minHeight", (info.minHeight / dp).toInt())
      try {
        val name = IconFactory.hash(info.provider.flattenToString(), "preview")
        val f = File(context.cacheDir, "widgets/$name.png")
        if (!f.exists()) {
          val d = info.loadPreviewImage(context, density) ?: info.loadIcon(context, density)
          if (d != null) {
            val bmp = IconFactory.toBitmap(d)
            val scale = minOf(1f, 480f / maxOf(bmp.width, bmp.height))
            val scaled = android.graphics.Bitmap.createScaledBitmap(
                bmp, maxOf(1, (bmp.width * scale).toInt()), maxOf(1, (bmp.height * scale).toInt()), true)
            IconFactory.save(scaled, f)
          }
        }
        if (f.exists()) o.put("preview", "file://" + f.absolutePath)
      } catch (_: Exception) {}
      arr.put(o)
    }
    return arr
  }
}

/** Container that hosts one AppWidgetHostView inside the React view tree. */
class WidgetContainer(private val reactContext: ThemedReactContext) : FrameLayout(reactContext) {
  private var widgetId = -1
  private var hostView: AppWidgetHostView? = null

  fun setWidget(id: Int) {
    if (id == widgetId) return
    widgetId = id
    removeAllViews()
    hostView = null
    if (id < 0) return
    val mgr = AppWidgetManager.getInstance(context)
    val info = mgr.getAppWidgetInfo(id) ?: return
    // Not the Activity: its AppCompat inflater swaps a widget's ImageView for AppCompatImageView,
    // which RemoteViews rejects ("Couldn't add widget").
    val ctx = reactContext.applicationContext
    val view = WidgetHostHolder.get(ctx).createView(ctx, id, info)
    hostView = view
    addView(view, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    updateSize()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    updateSize()
  }

  private fun updateSize() {
    val v = hostView ?: return
    if (width == 0 || height == 0) return
    val d = resources.displayMetrics.density
    val wDp = width / d
    val hDp = height / d
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        v.updateAppWidgetSize(Bundle(), listOf(SizeF(wDp, hDp)))
      } else {
        @Suppress("DEPRECATION")
        v.updateAppWidgetSize(null, wDp.toInt(), hDp.toInt(), wDp.toInt(), hDp.toInt())
      }
    } catch (_: Exception) {}
  }

  private var downX = 0f
  private var downY = 0f
  private val slop = ViewConfiguration.get(reactContext).scaledTouchSlop

  // A tap on an Android widget is the widget's own. Once the finger travels it is a swipe, and
  // the screen around it (paging, scrolling, home gestures) may take over.
  override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
    when (ev.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = ev.x
        downY = ev.y
        parent?.requestDisallowInterceptTouchEvent(true)
      }
      MotionEvent.ACTION_MOVE ->
          if (abs(ev.x - downX) > slop || abs(ev.y - downY) > slop) {
            parent?.requestDisallowInterceptTouchEvent(false)
          }
    }
    return super.dispatchTouchEvent(ev)
  }

  // React Native lays out its own views only; lay out the native child ourselves.
  private val measureAndLayout = Runnable {
    measure(
        MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
        MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY))
    layout(left, top, right, bottom)
  }

  override fun requestLayout() {
    super.requestLayout()
    post(measureAndLayout)
  }
}

@ReactModule(name = LancherWidgetViewManager.NAME)
class LancherWidgetViewManager :
    SimpleViewManager<WidgetContainer>(), LancherWidgetViewManagerInterface<WidgetContainer> {
  private val delegate = LancherWidgetViewManagerDelegate(this)

  override fun getDelegate(): ViewManagerDelegate<WidgetContainer> = delegate

  override fun getName(): String = NAME

  override fun createViewInstance(context: ThemedReactContext) = WidgetContainer(context)

  @ReactProp(name = "widgetId", defaultInt = -1)
  override fun setWidgetId(view: WidgetContainer, value: Int) {
    view.setWidget(value)
  }

  companion object {
    const val NAME = "LancherWidgetView"
  }
}
