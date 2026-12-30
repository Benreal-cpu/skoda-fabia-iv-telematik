package de.fabia4.telematik;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

public class TelematikWidgetProvider extends AppWidgetProvider {
    public static final String PREFS_NAME = "telematik_widget_prefs";
    public static final String KEY_RANGE = "range_text";
    public static final String KEY_TANK = "tank_text";
    public static final String KEY_SUB = "sub_text";

    public static void updateWidget(Context context, AppWidgetManager manager, int widgetId) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String range = prefs.getString(KEY_RANGE, "— km");
        String tank = prefs.getString(KEY_TANK, "50 L");
        String sub = prefs.getString(KEY_SUB, "Bereit · Tippen zum Start");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_telematik);
        views.setTextViewText(R.id.widget_range, range);
        views.setTextViewText(R.id.widget_tank, tank);
        views.setTextViewText(R.id.widget_sub, sub);

        Intent startIntent = new Intent(context, MainActivity.class);
        startIntent.setAction(StartDriveActivity.ACTION_START_DRIVE);
        startIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent startPending = PendingIntent.getActivity(
                context,
                1001,
                startIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_btn_start, startPending);

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openPending = PendingIntent.getActivity(
                context,
                1002,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root, openPending);

        manager.updateAppWidget(widgetId, views);
    }

    public static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, TelematikWidgetProvider.class));
        for (int id : ids) {
            updateWidget(context, manager, id);
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            updateWidget(context, appWidgetManager, id);
        }
    }
}
