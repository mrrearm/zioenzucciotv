import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const androidAppDir = path.join(rootDir, 'android', 'app', 'src', 'main');
const resDir = path.join(androidAppDir, 'res');
const assetsDir = path.join(rootDir, 'android-assets');

if (!fs.existsSync(androidAppDir)) {
  console.error('Directory android/app/src/main non trovata. Esegui prima: npx cap add android');
  process.exit(1);
}

// 1. Copy user logo into all Android mipmap densities + adaptive icon foreground
const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
for (const d of densities) {
  const srcIcon = path.join(assetsDir, `ic_launcher_${d}.png`);
  const mipmapDir = path.join(resDir, `mipmap-${d}`);
  if (fs.existsSync(srcIcon)) {
    fs.mkdirSync(mipmapDir, { recursive: true });
    fs.copyFileSync(srcIcon, path.join(mipmapDir, 'ic_launcher.png'));
    fs.copyFileSync(srcIcon, path.join(mipmapDir, 'ic_launcher_round.png'));
  }
}

const fgSrc = path.join(assetsDir, 'ic_launcher_foreground.png');
if (fs.existsSync(fgSrc)) {
  const drawableNodpi = path.join(resDir, 'drawable-nodpi');
  fs.mkdirSync(drawableNodpi, { recursive: true });
  fs.copyFileSync(fgSrc, path.join(drawableNodpi, 'ic_launcher_foreground.png'));

  // Remove default vector foreground if present (including drawable-v24) so our PNG logo takes precedence
  for (const dirName of ['drawable', 'drawable-v24']) {
    const p = path.join(resDir, dirName, 'ic_launcher_foreground.xml');
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
}

const valuesDir = path.join(resDir, 'values');
fs.mkdirSync(valuesDir, { recursive: true });
fs.writeFileSync(
  path.join(valuesDir, 'ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#161A20</color>
</resources>
`,
  'utf8'
);

const anydpiDir = path.join(resDir, 'mipmap-anydpi-v26');
fs.mkdirSync(anydpiDir, { recursive: true });
const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`;
fs.writeFileSync(path.join(anydpiDir, 'ic_launcher.xml'), adaptiveXml, 'utf8');
fs.writeFileSync(path.join(anydpiDir, 'ic_launcher_round.xml'), adaptiveXml, 'utf8');

// 2. Enforce solid system bars (top battery/clock status bar + bottom navigation buttons NEVER covered!)
const stylesXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="colorPrimary">#1C212A</item>
        <item name="colorPrimaryDark">#161A20</item>
        <item name="colorAccent">#38BDF8</item>
        <item name="android:windowBackground">#161A20</item>
        <item name="android:statusBarColor">#161A20</item>
        <item name="android:navigationBarColor">#161A20</item>
        <item name="android:windowLightStatusBar">false</item>
        <item name="android:fitsSystemWindows">true</item>
    </style>

    <style name="AppTheme.NoActionBar" parent="AppTheme">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
    </style>

    <style name="AppTheme.NoActionBarLaunch" parent="AppTheme.NoActionBar">
        <item name="android:background">#161A20</item>
    </style>
</resources>
`;
fs.writeFileSync(path.join(valuesDir, 'styles.xml'), stylesXml, 'utf8');

// Android 15+ (API 35) explicit opt-out from forced edge-to-edge overlap (only when compileSdkVersion >= 35)
const variablesGradlePath = path.join(rootDir, 'android', 'variables.gradle');
let compileSdk = 35;
if (fs.existsSync(variablesGradlePath)) {
  const varsText = fs.readFileSync(variablesGradlePath, 'utf8');
  const match = varsText.match(/compileSdkVersion\s*=\s*(\d+)/);
  if (match) compileSdk = Number(match[1]);
}

if (compileSdk >= 35) {
  const valuesV35Dir = path.join(resDir, 'values-v35');
  fs.mkdirSync(valuesV35Dir, { recursive: true });
  const stylesV35Xml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="colorPrimary">#1C212A</item>
        <item name="colorPrimaryDark">#161A20</item>
        <item name="colorAccent">#38BDF8</item>
        <item name="android:windowBackground">#161A20</item>
        <item name="android:statusBarColor">#161A20</item>
        <item name="android:navigationBarColor">#161A20</item>
        <item name="android:windowLightStatusBar">false</item>
        <item name="android:windowLightNavigationBar">false</item>
        <item name="android:fitsSystemWindows">true</item>
        <item name="android:windowOptOutEdgeToEdgeEnforcement">true</item>
    </style>

    <style name="AppTheme.NoActionBar" parent="AppTheme">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
    </style>

    <style name="AppTheme.NoActionBarLaunch" parent="AppTheme.NoActionBar">
        <item name="android:background">#161A20</item>
    </style>
</resources>
`;
  fs.writeFileSync(path.join(valuesV35Dir, 'styles.xml'), stylesV35Xml, 'utf8');
}

// 3. Patch MainActivity.java to apply WindowInsets padding for top status bar & bottom navigation bar
//    AND configure WebView for seamless autoplay + mixed-content live streams
const mainActivityDir = path.join(androidAppDir, 'java', 'io', 'github', 'mrrearm', 'zioenzucciotv');
fs.mkdirSync(mainActivityDir, { recursive: true });
const mainActivityJava = `package io.github.mrrearm.zioenzucciotv;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        int barColor = Color.parseColor("#161A20");

        // Never draw behind the top status bar (battery + clock) or bottom navigation buttons
        WindowCompat.setDecorFitsSystemWindows(window, true);
        window.setStatusBarColor(barColor);
        window.setNavigationBarColor(barColor);

        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(window, window.getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }

        // Belt-and-suspenders systemBars insets padding for Android 15+ devices
        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            contentView.setBackgroundColor(barColor);
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (view, windowInsets) -> {
                Insets bars = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return windowInsets;
            });
            ViewCompat.requestApplyInsets(contentView);
        }

        // Enable instant autoplay, mixed-content live TV streams & strict vertical scrolling in WebView
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.setHorizontalScrollBarEnabled(false);
            webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
            WebSettings settings = webView.getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }
    }
}
`;
fs.writeFileSync(path.join(mainActivityDir, 'MainActivity.java'), mainActivityJava, 'utf8');

// 4. Patch AndroidManifest.xml to allow cleartext broadcast streams
const manifestPath = path.join(androidAppDir, 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  if (!manifest.includes('android:usesCleartextTraffic')) {
    manifest = manifest.replace(
      '<application',
      '<application\n        android:usesCleartextTraffic="true"'
    );
  }
  fs.writeFileSync(manifestPath, manifest, 'utf8');
}

console.log('Configurazione Android completata: icona logo + safe-area status bar e navigation bar attive.');
