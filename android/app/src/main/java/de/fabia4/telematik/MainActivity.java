package de.fabia4.telematik;

import android.Manifest;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import java.util.Calendar;
import java.util.Locale;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity implements TextToSpeech.OnInitListener {
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private boolean pendingStartDrive = false;

    public class TelematikBridge {
        @JavascriptInterface
        public void setKeepScreenOn(final boolean keepOn) {
            runOnUiThread(() -> {
                if (keepOn) {
                    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }

        @JavascriptInterface
        public void speakText(final String text) {
            if (text == null || text.trim().isEmpty()) return;
            runOnUiThread(() -> {
                if (tts != null && ttsReady) {
                    tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "telematik_assist");
                }
            });
        }

        @JavascriptInterface
        public void updateWidgetData(final String rangeText, final String tankText, final String subText) {
            SharedPreferences prefs = getSharedPreferences(TelematikWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                    .putString(TelematikWidgetProvider.KEY_RANGE, rangeText != null ? rangeText : "— km")
                    .putString(TelematikWidgetProvider.KEY_TANK, tankText != null ? tankText : "— L")
                    .putString(TelematikWidgetProvider.KEY_SUB, subText != null ? subText : "Telematik")
                    .apply();
            TelematikWidgetProvider.refreshAll(MainActivity.this);
        }

        @JavascriptInterface
        public void scheduleMorningReminder(
                final boolean enabled,
                final int hour,
                final int minute,
                final String title,
                final String body
        ) {
            AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;

            Intent intent = new Intent(MainActivity.this, MorningReminderReceiver.class);
            intent.putExtra(MorningReminderReceiver.EXTRA_TITLE, title);
            intent.putExtra(MorningReminderReceiver.EXTRA_BODY, body);

            int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pi = PendingIntent.getBroadcast(MainActivity.this, 4201, intent, flags);

            if (!enabled) {
                am.cancel(pi);
                return;
            }

            Calendar cal = Calendar.getInstance();
            cal.set(Calendar.HOUR_OF_DAY, Math.max(0, Math.min(23, hour)));
            cal.set(Calendar.MINUTE, Math.max(0, Math.min(59, minute)));
            cal.set(Calendar.SECOND, 0);
            if (cal.getTimeInMillis() <= System.currentTimeMillis() + 5000L) {
                cal.add(Calendar.DAY_OF_YEAR, 1);
            }

            am.setInexactRepeating(
                    AlarmManager.RTC_WAKEUP,
                    cal.getTimeInMillis(),
                    AlarmManager.INTERVAL_DAY,
                    pi
            );
        }

        @JavascriptInterface
        public String getSystemHealthJson() {
            try {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                boolean ignoringBattery = pm != null && pm.isIgnoringBatteryOptimizations(getPackageName());
                boolean hasFineLoc = ContextCompat.checkSelfPermission(
                        MainActivity.this,
                        Manifest.permission.ACCESS_FINE_LOCATION
                ) == PackageManager.PERMISSION_GRANTED;
                boolean hasNotif = Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(
                        MainActivity.this,
                        Manifest.permission.POST_NOTIFICATIONS
                ) == PackageManager.PERMISSION_GRANTED;

                JSONObject obj = new JSONObject();
                obj.put("ignoringBatteryOpt", ignoringBattery);
                obj.put("hasFineLocation", hasFineLoc);
                obj.put("hasNotificationPerm", hasNotif);
                return obj.toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public void openBatterySettings() {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                    startActivity(i);
                } catch (Exception ignored) {
                    openAppSettings();
                }
            });
        }

        @JavascriptInterface
        public void openAppSettings() {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    i.setData(Uri.fromParts("package", getPackageName(), null));
                    startActivity(i);
                } catch (Exception ignored) {
                    // ignore
                }
            });
        }

        @JavascriptInterface
        public boolean consumeStartDriveIntent() {
            boolean val = pendingStartDrive;
            pendingStartDrive = false;
            return val;
        }
    }

    private boolean isStartDriveIntent(Intent intent) {
        if (intent == null) return false;
        String action = intent.getAction();
        if (StartDriveActivity.ACTION_START_DRIVE.equals(action)) return true;
        Uri data = intent.getData();
        return data != null && "telematik".equals(data.getScheme()) && "start-drive".equals(data.getHost());
    }

    private boolean isFuelIntent(Intent intent) {
        if (intent == null) return false;
        Uri data = intent.getData();
        return data != null && "telematik".equals(data.getScheme()) && "fuel".equals(data.getHost());
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (isStartDriveIntent(getIntent())) {
            pendingStartDrive = true;
        }

        getWindow().getDecorView().setBackgroundColor(Color.BLACK);
        tts = new TextToSpeech(this, this);

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.setBackgroundColor(Color.BLACK);
            webView.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
            webView.addJavascriptInterface(new TelematikBridge(), "AndroidBridge");

            WebSettings settings = webView.getSettings();
            settings.setGeolocationEnabled(true);
            settings.setTextZoom(100);
            settings.setUseWideViewPort(true);
            settings.setLoadWithOverviewMode(true);
            settings.setDomStorageEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (isStartDriveIntent(intent)) {
            pendingStartDrive = true;
            dispatchJsEvent("telematikStartDrive");
        } else if (isFuelIntent(intent)) {
            dispatchJsEvent("telematikOpenFuel");
        }
    }

    private void dispatchJsEvent(final String eventName) {
        runOnUiThread(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(
                        "window.dispatchEvent(new Event('" + eventName + "'));",
                        null
                );
            }
        });
    }

    @Override
    public void onInit(int status) {
        if (status == TextToSpeech.SUCCESS && tts != null) {
            int res = tts.setLanguage(Locale.GERMAN);
            tts.setSpeechRate(1.04f);
            ttsReady = res != TextToSpeech.LANG_MISSING_DATA && res != TextToSpeech.LANG_NOT_SUPPORTED;
        }
    }

    @Override
    public void onDestroy() {
        if (tts != null) {
            tts.stop();
            tts.shutdown();
            tts = null;
        }
        super.onDestroy();
    }
}
