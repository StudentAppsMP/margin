package app.margin.companion;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.IBinder;
import android.os.PowerManager;

/** Keeps Margin running behind other apps while it listens, or while the person logs in to ChatGPT in the browser. Android wants a notification for that. */
public class Busy extends Service {
  static final int LISTEN = 1, LOGIN = 2;
  private PowerManager.WakeLock awake;

  @Override public int onStartCommand(Intent in, int flags, int id) {
    int what = in == null ? 0 : in.getIntExtra("what", 0), type = ((what & LISTEN) != 0 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE : 0) | ((what & LOGIN) != 0 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC : 0);
    if (what != 0) try { startForeground(1, note((what & LISTEN) != 0 ? "Margin is listening" : "Waiting for your login"), type); } catch (RuntimeException e) { what = 0; }   // not allowed from the background: go on without it
    boolean hold = (what & LISTEN) != 0;
    if (hold && awake == null) { awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "margin:listen"); awake.acquire(6 * 3600 * 1000L); }
    if (!hold) rest();
    if (what == 0) { stopForeground(STOP_FOREGROUND_REMOVE); stopSelf(); }
    return START_NOT_STICKY;
  }
  private Notification note(String text) {
    getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("busy", "While Margin listens", NotificationManager.IMPORTANCE_LOW));
    PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, Main.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE);
    return new Notification.Builder(this, "busy").setSmallIcon(R.drawable.note).setContentTitle(text).setContentText("Press to go back to it").setContentIntent(open).setOngoing(true).build();
  }
  private void rest() { if (awake != null && awake.isHeld()) awake.release(); awake = null; }
  /** Android's daily time for a login wait is used up. */
  @Override public void onTimeout(int id, int type) { stopSelf(); }
  @Override public void onDestroy() { rest(); }
  @Override public IBinder onBind(Intent in) { return null; }
}
