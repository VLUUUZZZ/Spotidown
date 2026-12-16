package com.kashima.spotidown;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.net.Uri;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.widget.RemoteViews;

/**
 * Widget de la pantalla de inicio: "DJ Nat" abre la app y arranca a Nat; pausa/siguiente mandan la
 * tecla multimedia (la recibe la sesión de la música, sin abrir la app).
 */
public class SpotidownWidget extends AppWidgetProvider {
    private static final String KEY = "com.kashima.spotidown.WIDGET_KEY";

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) {
            RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget);
            v.setOnClickPendingIntent(R.id.w_open, link(ctx, "abrir", 1));
            v.setOnClickPendingIntent(R.id.w_dj, link(ctx, "dj", 2));
            v.setOnClickPendingIntent(R.id.w_play, key(ctx, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, 3));
            v.setOnClickPendingIntent(R.id.w_next, key(ctx, KeyEvent.KEYCODE_MEDIA_NEXT, 4));
            mgr.updateAppWidget(id, v);
        }
    }

    private static PendingIntent link(Context ctx, String what, int code) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("spotidownapp://" + what), ctx, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(ctx, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent key(Context ctx, int keyCode, int code) {
        Intent i = new Intent(ctx, SpotidownWidget.class).setAction(KEY).putExtra("key", keyCode);
        return PendingIntent.getBroadcast(ctx, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        super.onReceive(ctx, intent);
        if (!KEY.equals(intent.getAction())) return;
        int k = intent.getIntExtra("key", KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE);
        AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
        long t = SystemClock.uptimeMillis();
        am.dispatchMediaKeyEvent(new KeyEvent(t, t, KeyEvent.ACTION_DOWN, k, 0));
        am.dispatchMediaKeyEvent(new KeyEvent(t, t, KeyEvent.ACTION_UP, k, 0));
    }
}
