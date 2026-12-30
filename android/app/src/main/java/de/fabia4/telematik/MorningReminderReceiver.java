package de.fabia4.telematik;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.core.app.NotificationCompat;

public class MorningReminderReceiver extends BroadcastReceiver {
    public static final String CHANNEL_ID = "telematik_morning_channel";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_BODY = "body";

    @Override
    public void onReceive(Context context, Intent intent) {
        NotificationManager nm =
                (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Beste Abfahrtszeit",
                    NotificationManager.IMPORTANCE_DEFAULT
            );
            channel.setDescription("Lokale Erinnerung vor deiner optimalen Grüne-Welle-Abfahrt");
            nm.createNotificationChannel(channel);
        }

        String title = intent.getStringExtra(EXTRA_TITLE);
        String body = intent.getStringExtra(EXTRA_BODY);
        if (title == null || title.isEmpty()) title = "Telematik · Beste Abfahrt";
        if (body == null || body.isEmpty()) body = "Starte jetzt für deine beste Grüne-Welle-Zeit.";

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setAction(StartDriveActivity.ACTION_START_DRIVE);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);

        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pending = PendingIntent.getActivity(context, 4201, openIntent, piFlags);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_tile_drive)
                .setContentTitle(title)
                .setContentText(body)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setAutoCancel(true)
                .setContentIntent(pending);

        try {
            nm.notify(4201, builder.build());
        } catch (SecurityException ignored) {
            // POST_NOTIFICATIONS denied
        }
    }
}
