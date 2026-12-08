package com.lancher

import android.annotation.SuppressLint
import android.graphics.Color
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableMap
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.NativeGestureUtil
import com.facebook.react.uimanager.events.Event
import com.facebook.react.viewmanagers.LancherHtmlViewManagerDelegate
import com.facebook.react.viewmanagers.LancherHtmlViewManagerInterface
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import kotlin.math.abs

/**
 * One custom widget (HTML made over the Claude bridge) in its own transparent WebView.
 * It talks to the launcher only through LancherNative.post, never leaves its own page, and if
 * its renderer dies the launcher carries on.
 */
class HtmlWidgetView(private val reactContext: ThemedReactContext) : FrameLayout(reactContext) {
  private companion object {
    val ICON_PATH = Regex("/(icons|custom)/([A-Za-z0-9_-]+\\.png)")
  }

  var html = ""
  /** JSON with the live values (media, theme, battery...) handed to the page. */
  @Volatile var feed = ""

  private var web: WebView? = null
  private var shownHtml: String? = null
  private var ready = false

  private inner class Bridge {
    /** The values as they are now, read by the page while it loads. */
    @JavascriptInterface
    fun state(): String = feed

    @JavascriptInterface
    fun post(message: String) {
      if (message.length <= 4000) this@HtmlWidgetView.post { emit(message) }
    }
  }

  @SuppressLint("SetJavaScriptEnabled")
  private fun create(): WebView {
    val w = WebView(reactContext.currentActivity ?: reactContext)
    w.setBackgroundColor(Color.TRANSPARENT)
    w.overScrollMode = View.OVER_SCROLL_NEVER
    w.isVerticalScrollBarEnabled = false
    w.isHorizontalScrollBarEnabled = false
    // Holding a finger on a widget does nothing: no text selection, menu or buzz.
    w.setOnLongClickListener { true }
    w.isHapticFeedbackEnabled = false
    w.settings.javaScriptEnabled = true
    w.settings.domStorageEnabled = true
    w.settings.allowFileAccess = false
    w.settings.allowContentAccess = false
    w.settings.textZoom = 100
    w.addJavascriptInterface(Bridge(), "LancherNative")
    w.webViewClient = object : WebViewClient() {
      override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        // A tapped link opens outside; nothing else may replace the widget's page.
        if (request.isForMainFrame && request.hasGesture()) {
          emit(JSONObject().put("type", "open").put("url", request.url.toString()).toString())
        }
        return true
      }

      // App icons for widgets that list apps. Only the launcher's own icon pictures are served.
      override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
        val url = request.url
        if (url.host != "widget.lancher.local") return null
        val path = ICON_PATH.matchEntire(url.path.orEmpty()) ?: return null
        val file = File(reactContext.filesDir, "${path.groupValues[1]}/${path.groupValues[2]}")
        return try {
          WebResourceResponse("image/png", null, file.inputStream())
        } catch (_: Exception) {
          WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0)))
        }
      }

      override fun onPageFinished(view: WebView, url: String?) {
        ready = true
        send()
      }

      override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
        emit(JSONObject().put("type", "error").put("message", "The widget stopped (out of memory or crashed)").toString())
        drop()
        return true
      }
    }
    w.webChromeClient = object : WebChromeClient() {
      override fun onConsoleMessage(message: ConsoleMessage): Boolean {
        if (message.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
          emit(JSONObject().put("type", "error").put("message", message.message().take(500)).toString())
        }
        return true
      }
    }
    addView(w, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    return w
  }

  /** Called after React set the props. */
  fun commit() {
    if (html != shownHtml) {
      try {
        val w = web ?: create().also { web = it }
        shownHtml = html
        ready = false
        w.loadDataWithBaseURL("https://widget.lancher.local/", html, "text/html", "utf-8", null)
      } catch (_: Exception) {
        // No WebView on this phone (or it is updating): leave the space empty.
      }
    } else {
      send()
    }
  }

  private fun send() {
    if (ready && feed.isNotEmpty()) {
      web?.evaluateJavascript("window.__lancher && window.__lancher($feed)", null)
    }
  }

  fun drop() {
    val w = web ?: return
    web = null
    ready = false
    removeView(w)
    w.destroy()
  }

  private var downX = 0f
  private var downY = 0f
  private var directionKnown = false
  private val slop = ViewConfiguration.get(reactContext).scaledTouchSlop

  // A touch that starts on a widget is the widget's: its buttons, sliders and swipes work, and
  // the home screen's tap, long-press and swipe handling lets go of it. Only an up and down drag
  // is given back, so the widget panel still scrolls.
  override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
    when (ev.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = ev.x
        downY = ev.y
        directionKnown = false
        // Without this React Native's own gesture handling cancels the touch as soon as the
        // finger shifts, and a button never gets its click.
        NativeGestureUtil.notifyNativeGestureStarted(this, ev)
        parent?.requestDisallowInterceptTouchEvent(true)
      }
      MotionEvent.ACTION_MOVE -> if (!directionKnown) {
        val dx = abs(ev.x - downX)
        val dy = abs(ev.y - downY)
        if (dx > slop / 2 && dx > dy) {
          directionKnown = true
        } else if (dy > slop) {
          directionKnown = true
          parent?.requestDisallowInterceptTouchEvent(false)
        }
      }
      MotionEvent.ACTION_UP -> NativeGestureUtil.notifyNativeGestureEnded(this, ev)
    }
    return super.dispatchTouchEvent(ev)
  }

  // No animations or video work while the widget is out of sight (another app, panel closed).
  override fun onVisibilityAggregated(isVisible: Boolean) {
    super.onVisibilityAggregated(isVisible)
    val w = web ?: return
    if (isVisible) {
      // Coming back: hand over what changed meanwhile and draw a fresh frame.
      w.onResume()
      send()
      w.invalidate()
    } else {
      w.onPause()
    }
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

  private fun emit(message: String) {
    UIManagerHelper.getEventDispatcherForReactTag(reactContext, id)
        ?.dispatchEvent(WidgetMessageEvent(UIManagerHelper.getSurfaceId(this), id, message))
  }
}

private class WidgetMessageEvent(surfaceId: Int, viewTag: Int, private val message: String) :
    Event<WidgetMessageEvent>(surfaceId, viewTag) {
  override fun getEventName() = "topWidgetMessage"

  override fun canCoalesce() = false

  override fun getEventData(): WritableMap = Arguments.createMap().apply { putString("message", message) }
}

class LancherHtmlViewManager :
    SimpleViewManager<HtmlWidgetView>(), LancherHtmlViewManagerInterface<HtmlWidgetView> {
  private val delegate = LancherHtmlViewManagerDelegate(this)

  override fun getDelegate(): ViewManagerDelegate<HtmlWidgetView> = delegate

  override fun getName(): String = NAME

  override fun createViewInstance(context: ThemedReactContext) = HtmlWidgetView(context)

  @ReactProp(name = "html")
  override fun setHtml(view: HtmlWidgetView, value: String?) {
    view.html = value.orEmpty()
  }

  @ReactProp(name = "feed")
  override fun setFeed(view: HtmlWidgetView, value: String?) {
    view.feed = value.orEmpty()
  }

  override fun onAfterUpdateTransaction(view: HtmlWidgetView) {
    super.onAfterUpdateTransaction(view)
    view.commit()
  }

  override fun onDropViewInstance(view: HtmlWidgetView) {
    view.drop()
    super.onDropViewInstance(view)
  }

  override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> =
      mutableMapOf("topWidgetMessage" to mutableMapOf("registrationName" to "onWidgetMessage"))

  companion object {
    const val NAME = "LancherHtmlView"
  }
}
