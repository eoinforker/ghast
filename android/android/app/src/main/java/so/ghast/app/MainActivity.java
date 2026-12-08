package so.ghast.app;

import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginHandle;

public class MainActivity extends BridgeActivity {

    /** The launch screen stays until the page says it is drawn, and never longer than this. */
    private static final long SPLASH_AT_MOST_MS = 2500;

    private volatile boolean ready = false;
    private long started;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        started = SystemClock.uptimeMillis();
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        splash.setKeepOnScreenCondition(() -> !ready && SystemClock.uptimeMillis() - started < SPLASH_AT_MOST_MS);
        registerPlugin(GhastPlugin.class);
        // A share that came with this launch is taken in onNewIntent (BridgeActivity calls it from load()), but not again
        // when the system rebuilds the activity from saved state with the same intent.
        if (savedInstanceState != null) getIntent().setAction(Intent.ACTION_MAIN);
        super.onCreate(savedInstanceState);

        // Drawn edge to edge, then kept clear of the status bar, the gesture bar, a cutout and the keyboard by padding,
        // so the page never sits under them. The strips show the page's colour (GhastPlugin.chrome).
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        View content = findViewById(android.R.id.content);
        ViewCompat.setOnApplyWindowInsetsListener(content, (v, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
            v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
            return WindowInsetsCompat.CONSUMED;
        });

        // The back gesture: the page closes what is open or goes back a view; at the top it hands back to the phone.
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    GhastPlugin p = plugin();
                    if (p != null && p.back()) return;
                    WebView web = bridge == null ? null : bridge.getWebView();
                    if (web != null && web.canGoBack()) web.goBack();
                    else moveTaskToBack(true);
                }
            }
        );
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        GhastPlugin p = plugin();
        Inbox inbox = p != null ? p.inbox() : new Inbox(this);
        if (inbox.takeShare(intent) > 0 && p != null) p.announce(true);
    }

    @Override
    public void onPause() {
        super.onPause();
        // The session cookie is written to disk now, not whenever the WebView gets round to it.
        CookieManager.getInstance().flush();
    }

    void ready() {
        ready = true;
    }

    private GhastPlugin plugin() {
        if (bridge == null) return null;
        PluginHandle h = bridge.getPlugin("Ghast");
        return h == null ? null : (GhastPlugin) h.getInstance();
    }
}
