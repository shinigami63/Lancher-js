package com.lancher

import android.app.Activity
import android.content.Context
import android.graphics.Canvas
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout

/**
 * Some displays (MediaTek phones among them) change how they put the screen together after 0.1 s
 * without a new frame, and change back at the next one. On a still home screen every status bar
 * update then makes the bright parts of the wallpaper blink. This one-pixel view hands over a new
 * frame often enough that the display never goes idle, and only while the launcher has focus.
 */
class SteadyScreenView(context: Context) : View(context) {
  private var running = false
  private var flip = false

  private val tick = object : Runnable {
    override fun run() {
      if (!running) return
      flip = !flip
      invalidate()
      postDelayed(this, FRAME_GAP_MS)
    }
  }

  private fun update() {
    val wanted = isAttachedToWindow && windowVisibility == VISIBLE && hasWindowFocus()
    if (wanted == running) return
    running = wanted
    removeCallbacks(tick)
    if (wanted) post(tick)
  }

  /** All but invisible, and never twice the same, so the frame is not thrown away. */
  override fun onDraw(canvas: Canvas) {
    canvas.drawColor(if (flip) 0x02000000 else 0x01000000)
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    update()
  }

  override fun onDetachedFromWindow() {
    running = false
    removeCallbacks(tick)
    super.onDetachedFromWindow()
  }

  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(visibility)
    update()
  }

  override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
    super.onWindowFocusChanged(hasWindowFocus)
    update()
  }

  companion object {
    private const val FRAME_GAP_MS = 50L
    private const val TAG = "steady-screen"

    fun set(activity: Activity, on: Boolean) {
      val root = activity.window.decorView as? ViewGroup ?: return
      val old = root.findViewWithTag<View>(TAG)
      if (on && old == null) {
        val view = SteadyScreenView(activity)
        view.tag = TAG
        root.addView(view, FrameLayout.LayoutParams(1, 1, Gravity.BOTTOM or Gravity.START))
      } else if (!on && old != null) {
        root.removeView(old)
      }
    }
  }
}
