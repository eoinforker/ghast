package so.ghast.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.Window;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.PickVisualMediaRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.util.Locale;
import org.json.JSONObject;

/**
 * The page's one door to the phone (window.Capacitor.Plugins.Ghast), used by ghast/src/web/phone.tsx.
 * The page asks; this answers. Nothing here talks to the service: what is kept goes through the web app,
 * into its archive, and is sent by its own sync.
 */
@CapacitorPlugin(name = "Ghast")
public class GhastPlugin extends Plugin {

    /** Pictures are read in parts, so a large photo never crosses the bridge as one string. */
    private static final int MAX_PART = 2 * 1024 * 1024;

    private Inbox inbox;
    private File cameraFile;

    @Override
    public void load() {
        inbox = new Inbox(getContext());
    }

    Inbox inbox() {
        if (inbox == null) inbox = new Inbox(getContext());
        return inbox;
    }

    /** Called by MainActivity when something new is waiting (a share arrived). */
    void announce(boolean fromShare) {
        JSObject data = new JSObject();
        data.put("share", fromShare);
        notifyListeners("shared", data, true);
    }

    /** Called by MainActivity on the back gesture. Returns false when the page isn't listening, so the activity answers. */
    boolean back() {
        if (!hasListeners("back")) return false;
        notifyListeners("back", new JSObject());
        return true;
    }

    @PluginMethod
    public void pending(PluginCall call) {
        JSArray items = new JSArray();
        for (JSONObject o : inbox().pending()) items.put(o);
        JSObject r = new JSObject();
        r.put("items", items);
        call.resolve(r);
    }

    /** One part of a waiting picture, as base64: { id, from } gives { data, total }. */
    @PluginMethod
    public void read(PluginCall call) {
        File f = inbox().fileOf(call.getString("id"));
        if (f == null) {
            call.reject("That is no longer waiting.");
            return;
        }
        long from = Math.max(0, call.getLong("from", 0L));
        try (RandomAccessFile raf = new RandomAccessFile(f, "r")) {
            long total = raf.length();
            int n = (int) Math.max(0, Math.min(MAX_PART, total - from));
            byte[] buf = new byte[n];
            raf.seek(from);
            raf.readFully(buf);
            JSObject r = new JSObject();
            r.put("data", Base64.encodeToString(buf, Base64.NO_WRAP));
            r.put("total", total);
            call.resolve(r);
        } catch (IOException e) {
            call.reject("That couldn’t be read.");
        }
    }

    /** The page has kept these in its archive: let them go. */
    @PluginMethod
    public void done(PluginCall call) {
        JSArray ids = call.getArray("ids", new JSArray());
        for (int i = 0; i < ids.length(); i++) inbox().done(ids.optString(i));
        call.resolve();
    }

    /** The system's photo picker (no permission needed), or its camera app. What comes back waits in the inbox. */
    @PluginMethod
    public void photos(PluginCall call) {
        Activity a = getActivity();
        if (Boolean.TRUE.equals(call.getBoolean("camera", false))) {
            try {
                File dir = new File(a.getCacheDir(), "camera");
                //noinspection ResultOfMethodCallIgnored
                dir.mkdirs();
                cameraFile = new File(dir, String.format(Locale.ROOT, "photo-%d.jpg", System.currentTimeMillis()));
                Uri out = FileProvider.getUriForFile(a, a.getPackageName() + ".fileprovider", cameraFile);
                Intent take = new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                    .putExtra(MediaStore.EXTRA_OUTPUT, out)
                    .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivityForResult(call, take, "tookPhoto");
            } catch (RuntimeException e) {
                call.reject("This phone has no camera app Ghast can use.");
            }
            return;
        }
        Intent pick = new ActivityResultContracts.PickMultipleVisualMedia(20).createIntent(
            a,
            new PickVisualMediaRequest.Builder().setMediaType(ActivityResultContracts.PickVisualMedia.ImageOnly.INSTANCE).build()
        );
        startActivityForResult(call, pick, "pickedPhotos");
    }

    @ActivityCallback
    private void tookPhoto(PluginCall call, ActivityResult result) {
        int n = 0;
        File f = cameraFile;
        cameraFile = null;
        if (result.getResultCode() == Activity.RESULT_OK && f != null && f.length() > 0) {
            Activity a = getActivity();
            Uri uri = FileProvider.getUriForFile(a, a.getPackageName() + ".fileprovider", f);
            if (inbox().takeFile(uri, "camera") != null) n = 1;
        }
        if (f != null) {
            //noinspection ResultOfMethodCallIgnored
            f.delete();
        }
        finishPick(call, n);
    }

    @ActivityCallback
    private void pickedPhotos(PluginCall call, ActivityResult result) {
        int n = 0;
        Intent data = result.getData();
        if (result.getResultCode() == Activity.RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null) {
                for (int i = 0; i < clip.getItemCount(); i++) if (inbox().takeFile(clip.getItemAt(i).getUri(), "photos") != null) n++;
            } else if (data.getData() != null && inbox().takeFile(data.getData(), "photos") != null) n++;
        }
        finishPick(call, n);
    }

    private void finishPick(PluginCall call, int n) {
        JSObject r = new JSObject();
        r.put("count", n);
        call.resolve(r);
        if (n > 0) announce(false);
    }

    /** A light tap under the finger: something was kept. Needs no permission. */
    @PluginMethod
    public void tick(PluginCall call) {
        getBridge()
            .executeOnMainThread(() -> {
                View v = getBridge().getWebView();
                int kind = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.KEYBOARD_TAP;
                v.performHapticFeedback(kind);
                call.resolve();
            });
    }

    /** The page is drawn: the launch screen may go. */
    @PluginMethod
    public void ready(PluginCall call) {
        if (getActivity() instanceof MainActivity) ((MainActivity) getActivity()).ready();
        call.resolve();
    }

    /**
     * The page's colour, so the strips behind the status bar and the gesture bar match it, with icons that read on it.
     * { dark } follows what the page shows, which is the system's choice unless Settings chose otherwise.
     */
    @PluginMethod
    public void chrome(PluginCall call) {
        boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
        int color = dark ? Color.parseColor("#131418") : Color.parseColor("#FCFBF9");
        String given = call.getString("color", "");
        if (given != null && given.matches("^#[0-9a-fA-F]{6}$")) color = Color.parseColor(given);
        final int paint = color;
        getBridge()
            .executeOnMainThread(() -> {
                Window w = getActivity().getWindow();
                w.getDecorView().setBackgroundColor(paint);
                WindowInsetsControllerCompat c = WindowCompat.getInsetsController(w, w.getDecorView());
                c.setAppearanceLightStatusBars(!dark);
                c.setAppearanceLightNavigationBars(!dark);
                call.resolve();
            });
    }

    /** Back to whatever the person was in before: after keeping something shared, or the back gesture at the top. */
    @PluginMethod
    public void leave(PluginCall call) {
        getBridge().executeOnMainThread(() -> getActivity().moveTaskToBack(true));
        call.resolve();
    }

    /** For the page's checks: what this shell can do. */
    @PluginMethod
    public void about(PluginCall call) {
        JSObject r = new JSObject();
        r.put("version", BuildConfig.VERSION_NAME);
        r.put("camera", new Intent(MediaStore.ACTION_IMAGE_CAPTURE).resolveActivity(getContext().getPackageManager()) != null);
        call.resolve(r);
    }
}
