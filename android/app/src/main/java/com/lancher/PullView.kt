package com.lancher

import android.content.Context
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.ViewGroupManager
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.Event
import com.facebook.react.uimanager.events.NativeGestureUtil
import com.facebook.react.viewmanagers.LancherPullViewManagerDelegate
import com.facebook.react.viewmanagers.LancherPullViewManagerInterface
import com.facebook.react.views.view.ReactViewGroup
import kotlin.math.abs
import kotlin.math.max

/**
 * Swipe down to close. Android gives a parent the first look at each touch, so this view can
 * take a downward swipe before the app list (a scroll view) turns it into its overscroll stretch,
 * but only when nothing under the finger can still scroll up. A list that is scrolled down
 * scrolls back up as usual.
 */
class PullView(context: Context) : ReactViewGroup(context) {
  var pullEnabled = true
  var ignoreRightPx = 0f
  var swipeEnabled = false

  private val slop = ViewConfiguration.get(context).scaledTouchSlop
  private val density = resources.displayMetrics.density
  private var downX = 0f
  private var downY = 0f
  private var watching = false
  private var dragging = false
  private var watchingSide = false
  private var sliding = false
  private var tracker: VelocityTracker? = null

  override fun onInterceptTouchEvent(ev: MotionEvent): Boolean {
    if (pullEnabled) {
      when (ev.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          downX = ev.rawX
          downY = ev.rawY
          dragging = false
          watching = ev.x < width - ignoreRightPx && !canScrollUpAt(this, ev.x, ev.y)
          sliding = false
          // The rows of chips and colours keep their own sideways scrolling.
          watchingSide = swipeEnabled && !canScrollSideAt(this, ev.x, ev.y)
        }
        MotionEvent.ACTION_MOVE -> if (watchingSide && !sliding && !dragging &&
            abs(ev.rawX - downX) > slop * 2 && abs(ev.rawX - downX) > abs(ev.rawY - downY) * 2) {
          // Clearly sideways: twice as far across as up or down.
          sliding = true
          watching = false
          watchingSide = false
          NativeGestureUtil.notifyNativeGestureStarted(this, ev)
          parent?.requestDisallowInterceptTouchEvent(true)
          return true
        } else if (watching && !dragging) {
          val dy = ev.rawY - downY
          val dx = ev.rawX - downX
          if (dy > slop && dy > abs(dx)) {
            start(ev)
            return true
          }
          if (dy < -slop || abs(dx) > slop) watching = false
        }
        MotionEvent.ACTION_POINTER_DOWN, MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
          watching = false
          watchingSide = false
        }
      }
    }
    return super.onInterceptTouchEvent(ev)
  }

  override fun onTouchEvent(ev: MotionEvent): Boolean {
    if (sliding) {
      if (ev.actionMasked == MotionEvent.ACTION_UP || ev.actionMasked == MotionEvent.ACTION_CANCEL) {
        val dx = (ev.rawX - downX) / density
        // Counted on release, and only past a fair distance, so a brush of the screen does nothing.
        if (ev.actionMasked == MotionEvent.ACTION_UP && abs(dx) >= 70f) emit("topSwipe", dx.toDouble(), 0.0)
        NativeGestureUtil.notifyNativeGestureEnded(this, ev)
        sliding = false
      }
      return true
    }
    if (!dragging) return super.onTouchEvent(ev)
    track(ev)
    val dy = max(0f, ev.rawY - downY - slop) / density
    when (ev.actionMasked) {
      MotionEvent.ACTION_MOVE -> emit("topPull", dy.toDouble(), 0.0)
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
        var vy = 0.0
        if (ev.actionMasked == MotionEvent.ACTION_UP) {
          tracker?.computeCurrentVelocity(1)
          vy = (tracker?.yVelocity ?: 0f).toDouble() / density
        }
        emit("topPullEnd", if (ev.actionMasked == MotionEvent.ACTION_UP) dy.toDouble() else 0.0, vy)
        NativeGestureUtil.notifyNativeGestureEnded(this, ev)
        tracker?.recycle()
        tracker = null
        dragging = false
        watching = false
      }
    }
    return true
  }

  private fun start(ev: MotionEvent) {
    dragging = true
    watching = false
    // Cancels the touch in JS, so the icon under the finger is not pressed.
    NativeGestureUtil.notifyNativeGestureStarted(this, ev)
    parent?.requestDisallowInterceptTouchEvent(true)
    tracker?.recycle()
    tracker = VelocityTracker.obtain()
    track(ev)
    emit("topPull", 0.0, 0.0)
  }

  /** Velocity in screen coordinates: this view moves under the finger once the drawer glides shut. */
  private fun track(ev: MotionEvent) {
    val e = MotionEvent.obtain(ev)
    e.setLocation(ev.rawX, ev.rawY)
    tracker?.addMovement(e)
    e.recycle()
  }

  /** Whether any view under the point could still scroll up (then the swipe is a scroll). */
  private fun canScrollUpAt(v: View, x: Float, y: Float): Boolean {
    if (v !== this && v.canScrollVertically(-1)) return true
    if (v !is ViewGroup) return false
    for (i in v.childCount - 1 downTo 0) {
      val c = v.getChildAt(i)
      if (c.visibility != View.VISIBLE) continue
      val cx = x + v.scrollX - c.left - c.translationX
      val cy = y + v.scrollY - c.top - c.translationY
      if (cx >= 0 && cy >= 0 && cx < c.width && cy < c.height && canScrollUpAt(c, cx, cy)) return true
    }
    return false
  }

  private fun canScrollSideAt(v: View, x: Float, y: Float): Boolean {
    if (v !== this && (v.canScrollHorizontally(-1) || v.canScrollHorizontally(1))) return true
    if (v !is ViewGroup) return false
    for (i in v.childCount - 1 downTo 0) {
      val c = v.getChildAt(i)
      if (c.visibility != View.VISIBLE) continue
      val cx = x + v.scrollX - c.left - c.translationX
      val cy = y + v.scrollY - c.top - c.translationY
      if (cx >= 0 && cy >= 0 && cx < c.width && cy < c.height && canScrollSideAt(c, cx, cy)) return true
    }
    return false
  }

  private fun emit(name: String, dy: Double, vy: Double) {
    val ctx = context as? ReactContext ?: return
    UIManagerHelper.getEventDispatcherForReactTag(ctx, id)
        ?.dispatchEvent(PullEvent(UIManagerHelper.getSurfaceId(this), id, name, dy, vy))
  }
}

private class PullEvent(
    surfaceId: Int,
    viewTag: Int,
    private val name: String,
    private val dy: Double,
    private val vy: Double,
) : Event<PullEvent>(surfaceId, viewTag) {
  override fun getEventName() = name

  override fun canCoalesce() = name == "topPull"

  override fun getEventData(): WritableMap =
      Arguments.createMap().apply {
        putDouble("dy", dy)
        putDouble("vy", vy)
      }
}

class LancherPullViewManager :
    ViewGroupManager<PullView>(), LancherPullViewManagerInterface<PullView> {
  private val delegate = LancherPullViewManagerDelegate(this)

  override fun getDelegate(): ViewManagerDelegate<PullView> = delegate

  override fun getName(): String = NAME

  override fun createViewInstance(context: ThemedReactContext) = PullView(context)

  @ReactProp(name = "pullEnabled", defaultBoolean = true)
  override fun setPullEnabled(view: PullView, value: Boolean) {
    view.pullEnabled = value
  }

  @ReactProp(name = "ignoreRight", defaultFloat = 0f)
  override fun setIgnoreRight(view: PullView, value: Float) {
    view.ignoreRightPx = value * view.resources.displayMetrics.density
  }

  @ReactProp(name = "swipeEnabled", defaultBoolean = false)
  override fun setSwipeEnabled(view: PullView, value: Boolean) {
    view.swipeEnabled = value
  }

  override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> =
      mutableMapOf(
          "topPull" to mutableMapOf("registrationName" to "onPull"),
          "topPullEnd" to mutableMapOf("registrationName" to "onPullEnd"),
          "topSwipe" to mutableMapOf("registrationName" to "onSwipe"))

  companion object {
    const val NAME = "LancherPullView"
  }
}
