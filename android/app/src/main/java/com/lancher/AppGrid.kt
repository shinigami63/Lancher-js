package com.lancher

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.text.TextPaint
import android.text.TextUtils
import android.util.LruCache
import android.util.TypedValue
import android.view.Choreographer
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.animation.OvershootInterpolator
import android.widget.FrameLayout
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.Event
import com.facebook.react.uimanager.events.NativeGestureUtil
import com.facebook.react.viewmanagers.LancherAppGridManagerDelegate
import com.facebook.react.viewmanagers.LancherAppGridManagerInterface
import java.lang.ref.WeakReference
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sign
import org.json.JSONArray
import org.json.JSONObject

/** Stiffness of the spring that carries the grid to a letter. */
private const val PULL = 28f

internal class GridApp(o: JSONObject) {
  val key: String = o.getString("k")
  val pkg: String = o.getString("p")
  val label: String = o.getString("l")
  val icon: String = o.optString("i")
  val letter: String = o.getString("h")
  val isNew = o.optBoolean("n")
  /** A custom text icon, drawn here instead of a picture. */
  val text: String? = if (o.has("t")) o.getString("t") else null
  val textBg = o.optInt("bg")
  val textFg = o.optInt("fg")
}

internal class GridStyle(context: Context, o: JSONObject) {
  private val dm = context.resources.displayMetrics
  fun dp(v: Float) = v * dm.density
  private fun sp(v: Float) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, v, dm)

  val columns = max(1, o.optInt("columns", 4))
  val iconPx = dp(o.optDouble("icon", 52.0).toFloat()).roundToInt()
  val rowPx = dp(o.optDouble("row", 90.0).toFloat()).roundToInt()
  val sidePx = dp(o.optDouble("side", 24.0).toFloat()).roundToInt()
  val bottomPx = dp(o.optDouble("bottom", 24.0).toFloat()).roundToInt()
  val showLabels = o.optBoolean("labels", true)
  val badges: String = o.optString("badges", "dot")
  val shape: String = o.optString("shape", "squircle")
  val accent = o.optInt("accent", -0x865e01)
  val onAccent = o.optInt("onAccent", -0x1)
  val badgeBorder = o.optInt("badgeBorder", -0xeeeeef)
  /** Where on the screen the A–Z letters are centred. */
  val middlePx = dp(o.optDouble("middle", 450.0).toFloat())

  private val family: String? = o.optString("font").ifEmpty { null }
  val label = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
    textSize = sp(o.optDouble("labelSize", 12.0).toFloat())
    color = o.optInt("textColor", -0x1)
    textAlign = Paint.Align.CENTER
    typeface = Typeface.create(family, Typeface.NORMAL)
  }
  val iconText = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
    textAlign = Paint.Align.CENTER
    typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
  }
  val badgeText = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
    textAlign = Paint.Align.CENTER
    textSize = sp(10.5f)
    color = onAccent
    typeface = Typeface.DEFAULT_BOLD
  }
}

/** App icons, decoded off the main thread and handed to the GPU before they are first shown. */
private object GridIcons {
  private val cache = object : LruCache<String, Bitmap>(64 * 1024) {
    override fun sizeOf(key: String, value: Bitmap) = value.byteCount / 1024
  }
  private val pool = Executors.newFixedThreadPool(2)
  private val main = Handler(Looper.getMainLooper())
  private val waiting = HashMap<String, MutableList<() -> Unit>>()

  fun get(uri: String, px: Int): Bitmap? = cache.get("$uri@$px")

  fun load(context: Context, uri: String, px: Int, done: (() -> Unit)? = null) {
    val key = "$uri@$px"
    if (uri.isEmpty() || cache.get(key) != null) return
    synchronized(waiting) {
      val list = waiting[key]
      if (list != null) {
        if (done != null) list.add(done)
        return
      }
      waiting[key] = if (done != null) mutableListOf(done) else mutableListOf()
    }
    val app = context.applicationContext
    pool.execute {
      try {
        val source = decode(app, Uri.parse(uri), px)
        if (source != null) {
          // Centre-cropped to a square, then no bigger than it is drawn.
          val side = min(source.width, source.height)
          var bitmap =
              if (source.width == source.height) source
              else Bitmap.createBitmap(source, (source.width - side) / 2, (source.height - side) / 2, side, side)
          if (side > px) bitmap = Bitmap.createScaledBitmap(bitmap, px, px, true)
          bitmap.prepareToDraw()
          cache.put(key, bitmap)
        }
      } catch (_: Throwable) {
        // A missing icon leaves an empty space; the next app list brings a new file.
      }
      val callbacks = synchronized(waiting) { waiting.remove(key) }
      if (!callbacks.isNullOrEmpty()) main.post { callbacks.forEach { it() } }
    }
  }

  private fun decode(context: Context, uri: Uri, px: Int): Bitmap? {
    fun open(options: BitmapFactory.Options): Bitmap? =
        if (uri.scheme == "file") BitmapFactory.decodeFile(uri.path, options)
        else context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    open(bounds)
    var sample = 1
    while (min(bounds.outWidth, bounds.outHeight) / (sample * 2) >= px) sample *= 2
    return open(BitmapFactory.Options().apply { inSampleSize = sample })
  }
}

/** One app, drawn in a single view: icon, badge and name. */
private class AppCell(context: Context, private val grid: AppGridView) : View(context) {
  var app: GridApp? = null
    private set
  private var badge = 0
  private var press = 1f
  private var pressing: ValueAnimator? = null
  private var shownLabel: CharSequence = ""
  private var labelFor = 0

  private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
  private val box = RectF()
  private val path = Path()

  fun bind(next: GridApp, count: Int) {
    app = next
    badge = count
    labelFor = 0
    pressing?.cancel()
    press = 1f
    contentDescription = next.label
    val style = grid.style ?: return
    if (next.text == null) GridIcons.load(context, next.icon, style.iconPx) { if (app === next) invalidate() }
    invalidate()
  }

  /** Lets the highlight fade the cell without an off-screen layer. */
  override fun hasOverlappingRendering() = false

  override fun setPressed(pressed: Boolean) {
    val was = isPressed
    super.setPressed(pressed)
    if (was == pressed) return
    pressing?.cancel()
    pressing = ValueAnimator.ofFloat(press, if (pressed) 0.88f else 1f).apply {
      duration = if (pressed) 90 else 220
      if (!pressed) interpolator = OvershootInterpolator(3f)
      addUpdateListener {
        press = it.animatedValue as Float
        invalidate()
      }
      start()
    }
  }

  override fun onDraw(canvas: Canvas) {
    val a = app ?: return
    val s = grid.style ?: return
    val size = s.iconPx.toFloat()
    val left = (width - size) / 2f
    val top = s.dp(6f)
    box.set(left, top, left + size, top + size)

    canvas.save()
    canvas.scale(press, press, width / 2f, top + size / 2f)
    if (a.text != null) {
      drawTextIcon(canvas, s, a.text, a)
    } else {
      GridIcons.get(a.icon, s.iconPx)?.let { canvas.drawBitmap(it, null, box, paint) }
    }
    drawBadge(canvas, s, left + size, top)
    canvas.restore()

    if (s.showLabels) {
      if (labelFor != width) {
        labelFor = width
        val name = if (a.isNew) "• ${a.label}" else a.label
        shownLabel = TextUtils.ellipsize(name, s.label, width - s.dp(4f), TextUtils.TruncateAt.END)
      }
      val baseline = top + size + s.dp(6f) - s.label.fontMetrics.ascent
      canvas.drawText(shownLabel, 0, shownLabel.length, width / 2f, baseline, s.label)
    }
  }

  private fun drawTextIcon(canvas: Canvas, s: GridStyle, text: String, a: GridApp) {
    val size = box.width()
    val r = when (s.shape) {
      "circle" -> size / 2
      "square" -> size * 0.08f
      "rounded" -> size * 0.24f
      "teardrop" -> size / 2
      else -> size * 0.32f
    }
    val corner = if (s.shape == "teardrop") size * 0.12f else r
    path.reset()
    path.addRoundRect(box, floatArrayOf(r, r, r, r, corner, corner, r, r), Path.Direction.CW)
    paint.color = a.textBg
    canvas.drawPath(path, paint)
    paint.color = -0x1
    s.iconText.color = a.textFg
    s.iconText.textSize = size * if (text.length > 1) 0.36f else 0.48f
    val m = s.iconText.fontMetrics
    canvas.drawText(text, box.centerX(), box.centerY() - (m.ascent + m.descent) / 2, s.iconText)
  }

  private fun drawBadge(canvas: Canvas, s: GridStyle, right: Float, top: Float) {
    if (badge <= 0 || s.badges == "off") return
    if (s.badges == "count") {
      val text = if (badge > 99) "99+" else badge.toString()
      val h = s.dp(20f)
      val w = max(h, s.badgeText.measureText(text) + s.dp(12f))
      box.set(right + s.dp(7f) - w, top - s.dp(5f), right + s.dp(7f), top - s.dp(5f) + h)
      paint.color = s.badgeBorder
      canvas.drawRoundRect(box, h / 2, h / 2, paint)
      box.inset(s.dp(2f), s.dp(2f))
      paint.color = s.accent
      canvas.drawRoundRect(box, h / 2, h / 2, paint)
      val m = s.badgeText.fontMetrics
      canvas.drawText(text, box.centerX(), box.centerY() - (m.ascent + m.descent) / 2, s.badgeText)
    } else {
      val cx = right + s.dp(1f) - s.dp(6.5f)
      val cy = top - s.dp(1f) + s.dp(6.5f)
      paint.color = s.badgeBorder
      canvas.drawCircle(cx, cy, s.dp(6.5f), paint)
      paint.color = s.accent
      canvas.drawCircle(cx, cy, s.dp(4.5f), paint)
    }
    paint.color = -0x1
  }
}

private class CellHolder(val cell: AppCell) : RecyclerView.ViewHolder(cell)

/**
 * The app drawer's grid. Only the apps on screen have a view, and going to a letter happens here,
 * frame by frame, without a trip through JavaScript.
 */
class AppGridView(context: Context) : FrameLayout(context) {
  private var apps: List<GridApp> = emptyList()
  private var order = IntArray(0)
  private var shown = IntArray(0)
  private var badges: Map<String, Int> = emptyMap()
  internal var style: GridStyle? = null
    private set
  /** The A–Z letters were used: the list is A to Z until the drawer closes. */
  private var azMode = false
  /** A letter was just held: every app, even if React has not cleared its filter yet. */
  private var everyApp = false
  private var lit: String? = null

  private var nextApps: String? = null
  private var nextOrder: String? = null
  private var nextStyle: String? = null
  private var nextBadges: String? = null
  private var nextReset = 0
  private var reset = 0

  /** Tells React Native when a scroll takes the finger, as its own scroll views do. */
  private val recycler =
      object : RecyclerView(context) {
        private var taken = false

        override fun onInterceptTouchEvent(e: MotionEvent): Boolean {
          val mine = super.onInterceptTouchEvent(e)
          if (mine && !taken) {
            taken = true
            NativeGestureUtil.notifyNativeGestureStarted(this, e)
          }
          return mine
        }

        override fun onTouchEvent(e: MotionEvent): Boolean {
          if (taken && (e.actionMasked == MotionEvent.ACTION_UP || e.actionMasked == MotionEvent.ACTION_CANCEL)) {
            taken = false
            NativeGestureUtil.notifyNativeGestureEnded(this, e)
          }
          return super.onTouchEvent(e)
        }
      }
  private val manager = GridLayoutManager(context, 4)
  private val adapter = Adapter()
  private var relayout: Runnable? = null
  private var relayoutPosted = false

  // The spring that carries the grid to a letter.
  private var gliding = false
  private var target = 0f
  private var springY = 0f
  private var at = 0
  private var speed = 0f
  private var lastFrame = 0L
  private val frame = object : Choreographer.FrameCallback {
    override fun doFrame(now: Long) {
      if (!gliding) return
      var left = if (lastFrame == 0L) 0.011f else min(0.05f, (now - lastFrame) / 1e9f)
      lastFrame = now
      while (left > 0f) {
        val h = min(0.008f, left)
        speed += (PULL * PULL * (target - springY) - 2 * PULL * speed) * h
        springY += speed * h
        left -= h
      }
      val resting = abs(target - springY) < 0.7f && abs(speed) < 30f
      if (resting) springY = target
      val step = springY.roundToInt() - at
      if (step != 0) {
        recycler.scrollBy(0, step)
        at += step
      }
      if (resting) stopGlide() else Choreographer.getInstance().postFrameCallback(this)
    }
  }

  init {
    relayout = Runnable {
      relayoutPosted = false
      layoutNow()
    }
    recycler.layoutManager = manager
    recycler.adapter = adapter
    recycler.itemAnimator = null
    recycler.clipToPadding = false
    recycler.isVerticalScrollBarEnabled = false
    recycler.setItemViewCacheSize(12)
    recycler.addOnScrollListener(object : RecyclerView.OnScrollListener() {
      override fun onScrollStateChanged(view: RecyclerView, state: Int) {
        if (state == RecyclerView.SCROLL_STATE_DRAGGING) stopGlide()
      }
    })
    recycler.addOnItemTouchListener(object : RecyclerView.SimpleOnItemTouchListener() {
      override fun onInterceptTouchEvent(view: RecyclerView, e: MotionEvent): Boolean {
        // A finger on the grid takes it back from the letters.
        if (e.actionMasked == MotionEvent.ACTION_DOWN) stopGlide()
        return false
      }
    })
    addView(recycler, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
  }

  // React Native lays out this view but not what is inside it, so it does that itself.
  override fun requestLayout() {
    super.requestLayout()
    val run = relayout ?: return
    if (!relayoutPosted) {
      relayoutPosted = true
      post(run)
    }
  }

  private fun layoutNow() {
    if (width == 0 || height == 0) return
    measure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY))
    layout(left, top, right, bottom)
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    current = WeakReference(this)
  }

  override fun onDetachedFromWindow() {
    stopGlide()
    if (current?.get() === this) current = null
    super.onDetachedFromWindow()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    applyPadding()
    requestLayout()
  }

  // ------------------------------------------------------------------ data from React

  fun setApps(json: String) { nextApps = json }
  fun setOrder(json: String) { nextOrder = json }
  fun setGridStyle(json: String) { nextStyle = json }
  fun setBadges(json: String) { nextBadges = json }
  fun setResetToken(token: Int) { nextReset = token }

  fun commit() {
    var changed = false
    nextStyle?.let {
      nextStyle = null
      val s = GridStyle(context, JSONObject(it))
      style = s
      manager.spanCount = s.columns
      // Cells measured for the old size are no use.
      recycler.adapter = adapter
      recycler.recycledViewPool.clear()
      applyPadding()
      changed = true
    }
    nextApps?.let {
      nextApps = null
      val array = JSONArray(it)
      apps = List(array.length()) { i -> GridApp(array.getJSONObject(i)) }
      changed = true
    }
    nextOrder?.let {
      nextOrder = null
      val array = JSONArray(it)
      order = IntArray(array.length()) { i -> array.getInt(i) }
      everyApp = false
      changed = true
    }
    nextBadges?.let {
      nextBadges = null
      val o = JSONObject(it)
      badges = o.keys().asSequence().associateWith { k -> o.getInt(k) }
      changed = true
    }
    // Every icon is made ready ahead of time, so none pops in while the grid is flying past.
    style?.let { s -> apps.forEach { if (it.text == null) GridIcons.load(context, it.icon, s.iconPx) } }
    if (nextReset != reset) {
      reset = nextReset
      stopGlide()
      azMode = false
      lit = null
      applyPadding()
      refresh()
      manager.scrollToPositionWithOffset(0, 0)
    } else if (changed) {
      val before = shown
      refresh()
      // A filter picked in A to Z starts from its first app.
      if (azMode && !shown.contentEquals(before)) manager.scrollToPositionWithOffset(0, 0)
    }
  }

  private fun refresh() {
    val wanted = order.filter { it < apps.size }
    shown = when {
      !azMode -> wanted.toIntArray()
      everyApp -> IntArray(apps.size) { it }
      // `apps` comes sorted A to Z, so sorting the indexes keeps the filtered apps that way.
      else -> wanted.sorted().toIntArray()
    }
    applyPadding()
    adapter.notifyDataSetChanged()
    requestLayout()
  }

  private fun applyPadding() {
    val s = style ?: return
    // Room below the last row during a slider visit, so every letter can come up to the same place.
    val room = if (azMode && shown.size == apps.size) (height * 0.65f).toInt() else 0
    recycler.setPadding(s.sidePx, 0, s.sidePx, s.bottomPx + room)
  }

  // ------------------------------------------------------------------ the A–Z letters

  /** The strip is on this letter: show A to Z, light its apps up and bring them to the middle. */
  fun scrubTo(letter: String) {
    everyApp = true
    val every = IntArray(apps.size) { it }
    if (!azMode || !shown.contentEquals(every)) {
      azMode = true
      if (!shown.contentEquals(every)) refresh()
      applyPadding()
      layoutNow()
    }
    lit = letter
    highlight()
    glideTo(letter)
  }

  fun scrubEnd() {
    lit = null
    highlight()
  }

  private fun highlight() {
    for (i in 0 until recycler.childCount) dress(recycler.getChildAt(i) as AppCell, true)
  }

  private fun dress(cell: AppCell, animate: Boolean) {
    val letter = lit
    val mine = letter != null && cell.app?.letter == letter
    val alpha = if (letter == null || mine) 1f else 0.25f
    val scale = if (letter == null) 1f else if (mine) 1.08f else 0.95f
    cell.animate().cancel()
    if (animate) {
      cell.animate().alpha(alpha).scaleX(scale).scaleY(scale).setDuration(if (letter == null) 140L else 100L).start()
    } else {
      cell.alpha = alpha
      cell.scaleX = scale
      cell.scaleY = scale
    }
  }

  private fun offset(): Float {
    val s = style ?: return 0f
    val first = manager.findFirstVisibleItemPosition()
    val view = manager.findViewByPosition(first) ?: return 0f
    return ((first / s.columns) * s.rowPx - view.top).toFloat()
  }

  private fun glideTo(letter: String) {
    val s = style ?: return
    val first = shown.indexOfFirst { apps[it].letter == letter }
    if (first < 0) return
    var last = first
    while (last + 1 < shown.size && apps[shown[last + 1]].letter == letter) last++
    // Up to three rows of the letter come to rest centred on the same line as the letters.
    val row = first / s.columns
    val span = min(3, max(1, last / s.columns - row + 1))
    val rows = ceil(shown.size / s.columns.toFloat()).toInt()
    val place = IntArray(2)
    getLocationInWindow(place)
    val most = max(0, rows * s.rowPx + recycler.paddingBottom - recycler.height).toFloat()
    target = ((row + span / 2f) * s.rowPx - (s.middlePx - place[1])).coerceIn(0f, most)

    var here = if (gliding) springY else offset()
    val reach = recycler.height * 0.45f
    if (abs(target - here) > reach) {
      // Far letters: skip most of the way, then ease in.
      here = target - sign(target - here) * reach
      val top = (here / s.rowPx).toInt()
      manager.scrollToPositionWithOffset(top * s.columns, -(here - top * s.rowPx).toInt())
      layoutNow()
      here = offset()
      speed = 0f
      springY = here
      at = here.roundToInt()
    }
    if (!gliding) {
      gliding = true
      speed = 0f
      springY = here
      at = here.roundToInt()
      lastFrame = 0L
      Choreographer.getInstance().postFrameCallback(frame)
    }
  }

  private fun stopGlide() {
    gliding = false
    speed = 0f
    Choreographer.getInstance().removeFrameCallback(frame)
  }

  private fun emit(name: String, key: String) {
    val ctx = context as? ReactContext ?: return
    UIManagerHelper.getEventDispatcherForReactTag(ctx, id)
        ?.dispatchEvent(GridEvent(UIManagerHelper.getSurfaceId(this), id, name, "key", key))
  }

  private inner class Adapter : RecyclerView.Adapter<CellHolder>() {
    override fun getItemCount() = if (style == null) 0 else shown.size

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): CellHolder {
      val cell = AppCell(parent.context, this@AppGridView)
      cell.layoutParams = RecyclerView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, style!!.rowPx)
      cell.isClickable = true
      cell.isFocusable = true
      cell.isHapticFeedbackEnabled = false
      cell.setOnClickListener { v -> (v as AppCell).app?.let { emit("topAppPress", it.key) } }
      cell.setOnLongClickListener { v ->
        (v as AppCell).app?.let { emit("topAppLongPress", it.key) }
        true
      }
      return CellHolder(cell)
    }

    override fun onBindViewHolder(holder: CellHolder, position: Int) {
      val app = apps[shown[position]]
      holder.cell.bind(app, badges[app.pkg] ?: 0)
      dress(holder.cell, false)
    }

    /** A cell kept aside while a letter was held comes back without being bound again. */
    override fun onViewAttachedToWindow(holder: CellHolder) {
      dress(holder.cell, false)
    }
  }

  companion object {
    /** The grid on screen, for the A–Z strip to steer. */
    var current: WeakReference<AppGridView>? = null
  }
}

internal class GridEvent(
    surfaceId: Int,
    viewTag: Int,
    private val name: String,
    private val field: String,
    private val value: String,
) : Event<GridEvent>(surfaceId, viewTag) {
  override fun getEventName() = name

  override fun canCoalesce() = false

  override fun getEventData(): WritableMap = Arguments.createMap().apply { putString(field, value) }
}

class LancherAppGridManager :
    SimpleViewManager<AppGridView>(), LancherAppGridManagerInterface<AppGridView> {
  private val delegate = LancherAppGridManagerDelegate(this)

  override fun getDelegate(): ViewManagerDelegate<AppGridView> = delegate

  override fun getName(): String = NAME

  override fun createViewInstance(context: ThemedReactContext) = AppGridView(context)

  @ReactProp(name = "apps")
  override fun setApps(view: AppGridView, value: String?) {
    view.setApps(value ?: "[]")
  }

  @ReactProp(name = "order")
  override fun setOrder(view: AppGridView, value: String?) {
    view.setOrder(value ?: "[]")
  }

  @ReactProp(name = "gridStyle")
  override fun setGridStyle(view: AppGridView, value: String?) {
    view.setGridStyle(value ?: "{}")
  }

  @ReactProp(name = "badges")
  override fun setBadges(view: AppGridView, value: String?) {
    view.setBadges(value ?: "{}")
  }

  @ReactProp(name = "resetToken", defaultInt = 0)
  override fun setResetToken(view: AppGridView, value: Int) {
    view.setResetToken(value)
  }

  override fun onAfterUpdateTransaction(view: AppGridView) {
    super.onAfterUpdateTransaction(view)
    view.commit()
  }

  override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> =
      mutableMapOf(
          "topAppPress" to mutableMapOf("registrationName" to "onAppPress"),
          "topAppLongPress" to mutableMapOf("registrationName" to "onAppLongPress"))

  companion object {
    const val NAME = "LancherAppGrid"
  }
}
