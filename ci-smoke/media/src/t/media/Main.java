package t.media;

import android.app.Activity;
import android.content.*;
import android.graphics.*;
import android.media.MediaMetadata;
import android.media.session.*;
import android.os.Bundle;
import android.util.Log;

public class Main extends Activity {
  static MediaSession s;
  void state(int st, long pos) {
    s.setPlaybackState(new PlaybackState.Builder()
        .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
            | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SEEK_TO)
        .setState(st, pos, 1f).build());
  }
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    Bitmap art = Bitmap.createBitmap(320, 320, Bitmap.Config.ARGB_8888);
    Canvas c = new Canvas(art);
    c.drawColor(0xFF141E3C);
    Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
    int[] colors = {0xFFF07850, 0xFFFABE5A, 0xFF5A3C96, 0xFF2896A0};
    for (int i = 0; i < 4; i++) { p.setColor(colors[i]); c.drawCircle(80 + i * 55, 110 + (i % 2) * 100, 85, p); }
    s = new MediaSession(this, "t");
    s.setCallback(new MediaSession.Callback() {
      public void onPause() { Log.i("MEDIATEST", "pause"); state(PlaybackState.STATE_PAUSED, 90000); }
      public void onPlay() { Log.i("MEDIATEST", "play"); state(PlaybackState.STATE_PLAYING, 90000); }
      public void onSkipToNext() { Log.i("MEDIATEST", "next"); }
      public void onSkipToPrevious() { Log.i("MEDIATEST", "previous"); }
      public void onSeekTo(long pos) { Log.i("MEDIATEST", "seek " + pos); }
    });
    s.setMetadata(new MediaMetadata.Builder()
        .putString(MediaMetadata.METADATA_KEY_TITLE, "Midnight City")
        .putString(MediaMetadata.METADATA_KEY_ARTIST, "M83")
        .putLong(MediaMetadata.METADATA_KEY_DURATION, 244000)
        .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, art).build());
    s.setActive(true);
    registerReceiver(new BroadcastReceiver() {
      public void onReceive(Context c, Intent i) {
        state("t.media.PLAY".equals(i.getAction()) ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_NONE, 83000);
      }
    }, new IntentFilter() {{ addAction("t.media.PLAY"); addAction("t.media.STOP"); }}, Context.RECEIVER_EXPORTED);
  }
}
