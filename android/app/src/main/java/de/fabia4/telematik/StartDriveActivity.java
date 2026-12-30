package de.fabia4.telematik;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;

/**
 * Dedicated launcher activity labeled "Telematik · Fahrt starten".
 * Samsung Modes & Routines can pick this directly under "Open app" when
 * Android Auto connects, jumping straight into the AMOLED driving mode.
 */
public class StartDriveActivity extends Activity {
    public static final String ACTION_START_DRIVE = "de.fabia4.telematik.ACTION_START_DRIVE";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent launch = new Intent(this, MainActivity.class);
        launch.setAction(ACTION_START_DRIVE);
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        startActivity(launch);
        finish();
    }
}
