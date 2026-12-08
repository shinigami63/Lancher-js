package com.lancher

import android.content.Intent
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate
import org.json.JSONObject

class MainActivity : ReactActivity() {
  private var stopped = true

  override fun getMainComponentName(): String = "Lancher"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)

  override fun onCreate(savedInstanceState: Bundle?) {
    // A launcher never restores old UI state; it always starts fresh.
    super.onCreate(null)
  }

  override fun onStart() {
    super.onStart()
    stopped = false
    try {
      WidgetHostHolder.get(this).startListening()
    } catch (_: Exception) {}
    LancherEvents.emit("launcherVisible")
  }

  override fun onStop() {
    super.onStop()
    stopped = true
    try {
      WidgetHostHolder.get(this).stopListening()
    } catch (_: Exception) {}
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    if (Intent.ACTION_MAIN == intent.action && intent.hasCategory(Intent.CATEGORY_HOME)) {
      // wasVisible = the user pressed Home while already looking at the launcher.
      LancherEvents.emit("homePressed", JSONObject().put("wasVisible", !stopped).toString())
    }
  }

  /** Back on the home screen must never close the launcher. */
  override fun invokeDefaultOnBackPressed() {}
}
