package com.lancher

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Typeface
import android.os.Build
import android.util.TypedValue
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.animation.DecelerateInterpolator
import com.facebook.react.bridge.ReactContext
import com.facebook.react.uimanager.PointerEvents
import com.facebook.react.uimanager.ReactPointerEventsView
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.NativeGestureUtil
import com.facebook.react.viewmanagers.LancherAzStripManagerDelegate
import com.facebook.react.viewmanagers.LancherAzStripManagerInterface
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import org.json.JSONObject

/**
 * The A–Z letters down the right edge of the drawer. It covers the drawer so the wave and the
 * bubble have room, but only takes touches that land on the letters themselves.
 */
class AzStripView(context: Context) : View(context), ReactPointerEventsView {
  /** Invisible to JavaScript's hit testing, so what is underneath keeps working. */
  override val pointerEvents: PointerEvents = PointerEvents.NONE

  private val dm = resources.displayMetrics
  private fun dp(v: Float) = v * dm.density

  private var letters: List<String> = emptyList()
  /** Where the column is centred, from the top of this view (px). */
  private var middle = 0f
  private var color = -0x1
  private var accent = -0x865e01
  private var onAccent = -0x1
  private var shownWanted = true

  private var touching = false
  private var index = -1
  private var finger = 0f
  /** 0 at rest, 1 while the finger is down: drives the wave and the bubble. */
  private var presence = 0f
  private var presenceAnimator: ValueAnimator? = null

  private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    textAlign = Paint.Align.CENTER
    typeface = Typeface.DEFAULT_BOLD
  }
  private val bubble = Paint(Paint.ANTI_ALIAS_FLAG)
  private val bubbleText = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    textAlign = Paint.Align.CENTER
    typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    textSize = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, 30f, dm)
  }

  fun setStrip(json: String) {
    val o = JSONObject(json)
    val all = o.optString("letters")
    letters = all.map { it.toString() }
    middle = dp(o.optDouble("middle", 450.0).toFloat())
    color = o.optInt("color", color)
    accent = o.optInt("accent", accent)
    onAccent = o.optInt("onAccent", onAccent)
    claimEdge()
    invalidate()
  }

  fun setShown(value: Boolean) {
    if (value == shownWanted) return
    shownWanted = value
    animate().alpha(if (value) 1f else 0f).setDuration(if (value) 220L else 140L).start()
  }

  private val step: Float
    get() = min(dp(18f), resources.displayMetrics.heightPixels * 0.55f / max(1, letters.size))

  /** Top of the column inside this view. It rides with the drawer, so no screen lookups. */
  private fun columnTop() = middle - step * letters.size / 2

  override fun onTouchEvent(e: MotionEvent): Boolean {
    when (e.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        if (!shownWanted || letters.size < 2) return false
        val top = columnTop()
        if (e.x < width - dp(36f) || e.y < top - dp(8f) || e.y > top + step * letters.size + dp(8f)) return false
        touching = true
        index = -1
        parent?.requestDisallowInterceptTouchEvent(true)
        NativeGestureUtil.notifyNativeGestureStarted(this, e)
        emit("topScrubStart", "")
        rise(1f, 140L)
        pick(e.y - top)
      }
      MotionEvent.ACTION_MOVE -> if (touching) pick(e.y - columnTop())
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> if (touching) {
        touching = false
        // The finger is up: the letter lets go of the apps straight away.
        AppGridView.current?.get()?.scrubEnd()
        emit("topScrub", "")
        NativeGestureUtil.notifyNativeGestureEnded(this, e)
        rise(0f, 180L)
      }
    }
    return touching || e.actionMasked == MotionEvent.ACTION_UP || e.actionMasked == MotionEvent.ACTION_CANCEL
  }

  private fun pick(y: Float) {
    finger = y.coerceIn(step / 2, step * (letters.size - 0.5f))
    val i = (finger / step - 0.5f).roundToInt().coerceIn(0, letters.size - 1)
    if (i != index) {
      index = i
      performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
      AppGridView.current?.get()?.scrubTo(letters[i])
      emit("topScrub", letters[i])
    }
    invalidate()
  }

  private fun rise(to: Float, duration: Long) {
    presenceAnimator?.cancel()
    presenceAnimator = ValueAnimator.ofFloat(presence, to).apply {
      this.duration = duration
      interpolator = DecelerateInterpolator()
      addUpdateListener {
        presence = it.animatedValue as Float
        invalidate()
      }
      start()
    }
  }

  /** How strongly a letter `d` places from the finger is pushed out. */
  private fun bump(d: Float): Float {
    val a = abs(d)
    return when {
      a < 1.3f -> 1f - 0.28f * (a / 1.3f)
      a < 2.6f -> 0.72f - 0.52f * ((a - 1.3f) / 1.3f)
      a < 4f -> 0.2f - 0.2f * ((a - 2.6f) / 1.4f)
      else -> 0f
    }
  }

  override fun onDraw(canvas: Canvas) {
    if (letters.size < 2) return
    val top = columnTop()
    val s = step
    val x = width - dp(18f)
    val base = dp(11f)
    for (i in letters.indices) {
      val centre = i * s + s / 2
      val amount = if (presence > 0f) presence * bump((finger - centre) / s) else 0f
      text.textSize = base * (1f + 0.6f * amount)
      text.color = color
      val m = text.fontMetrics
      canvas.drawText(letters[i], x - dp(36f) * amount, top + centre - (m.ascent + m.descent) / 2, text)
    }
    if (presence > 0f && index in letters.indices) {
      val radius = dp(31f) * (0.5f + 0.5f * presence)
      val cx = width - dp(36f + 40f + 31f)
      val cy = top + finger
      bubble.color = accent
      bubble.alpha = (255 * presence).toInt()
      canvas.drawCircle(cx, cy, radius, bubble)
      bubbleText.color = onAccent
      bubbleText.alpha = (255 * presence).toInt()
      val m = bubbleText.fontMetrics
      canvas.drawText(letters[index], cx, cy - (m.ascent + m.descent) / 2, bubbleText)
    }
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    claimEdge()
  }

  /** A swipe that starts on the letters is for the letters, not the system's back gesture. */
  private fun claimEdge() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && letters.size > 1 && width > 0) {
      val y = columnTop().toInt()
      val tall = min(dp(200f), step * letters.size).toInt()
      systemGestureExclusionRects = listOf(Rect(width - dp(36f).toInt(), y, width, y + tall))
    }
  }

  private fun emit(name: String, letter: String) {
    val ctx = context as? ReactContext ?: return
    UIManagerHelper.getEventDispatcherForReactTag(ctx, id)
        ?.dispatchEvent(GridEvent(UIManagerHelper.getSurfaceId(this), id, name, "letter", letter))
  }
}

class LancherAzStripManager :
    SimpleViewManager<AzStripView>(), LancherAzStripManagerInterface<AzStripView> {
  private val delegate = LancherAzStripManagerDelegate(this)

  override fun getDelegate(): ViewManagerDelegate<AzStripView> = delegate

  override fun getName(): String = NAME

  override fun createViewInstance(context: ThemedReactContext) = AzStripView(context)

  @ReactProp(name = "strip")
  override fun setStrip(view: AzStripView, value: String?) {
    view.setStrip(value ?: "{}")
  }

  @ReactProp(name = "shown", defaultBoolean = true)
  override fun setShown(view: AzStripView, value: Boolean) {
    view.setShown(value)
  }

  override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> =
      mutableMapOf(
          "topScrubStart" to mutableMapOf("registrationName" to "onScrubStart"),
          "topScrub" to mutableMapOf("registrationName" to "onScrub"))

  companion object {
    const val NAME = "LancherAzStrip"
  }
}
