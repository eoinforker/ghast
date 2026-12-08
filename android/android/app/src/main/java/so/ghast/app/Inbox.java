package so.ghast.app;

import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * What was shared to Ghast, or taken with the camera or chosen from the photos, until the page has kept it.
 * Each thing is a small JSON file and, for a picture, a copy of its bytes, in the app's own files: a shared
 * address is only readable for a moment, and the person may not be signed in, or online, yet. The page takes
 * them with pending() and read(), and lets them go with done() once they are in the archive.
 */
final class Inbox {

    /** Larger files are left where they are: the service keeps nothing over 200 MB, and a phone share that big is a film. */
    static final long MAX_BYTES = 200L * 1024 * 1024;
    /** Words beyond this are cut: the web app keeps a note of at most 100,000 characters. */
    static final int MAX_TEXT = 100_000;

    private final File dir;
    private final ContentResolver resolver;

    Inbox(Context context) {
        this.dir = new File(context.getFilesDir(), "inbox");
        this.resolver = context.getContentResolver();
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
    }

    /** Takes in what an ACTION_SEND or ACTION_SEND_MULTIPLE intent carries. Returns how many things were kept. */
    int takeShare(Intent intent) {
        if (intent == null) return 0;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) return 0;
        int n = 0;
        for (Uri uri : streamsOf(intent)) if (takeFile(uri, "share") != null) n++;
        CharSequence words = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (words != null && words.toString().trim().length() > 0) {
            String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
            if (takeText(words.toString(), subject) != null) n++;
        }
        return n;
    }

    private List<Uri> streamsOf(Intent intent) {
        List<Uri> out = new ArrayList<>();
        try {
            if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
                ArrayList<Uri> many = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (many != null) out.addAll(many);
            } else {
                Uri one = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (one != null) out.add(one);
            }
        } catch (RuntimeException ignored) {
            // A sender that put something else under EXTRA_STREAM: fall back to the clip below.
        }
        ClipData clip = intent.getClipData();
        if (out.isEmpty() && clip != null) {
            for (int i = 0; i < clip.getItemCount(); i++) {
                Uri u = clip.getItemAt(i).getUri();
                if (u != null) out.add(u);
            }
        }
        return out;
    }

    /** Copies a picture in. Only pictures: anything else shared as a stream is left alone. */
    String takeFile(Uri uri, String source) {
        if (uri == null) return null;
        String scheme = uri.getScheme();
        // Only what another app hands over by content address, or our own camera file: never a path into this app's own files.
        if (!"content".equals(scheme)) return null;
        String mime = resolver.getType(uri);
        String name = nameOf(uri);
        if (mime == null) mime = mimeFromName(name);
        if (mime == null || !mime.startsWith("image/")) return null;
        String id = newId();
        File bytes = new File(dir, id + ".bin");
        long size = 0;
        try (InputStream in = resolver.openInputStream(uri); OutputStream out = new FileOutputStream(bytes)) {
            if (in == null) return null;
            byte[] buf = new byte[64 * 1024];
            for (int r; (r = in.read(buf)) != -1; ) {
                size += r;
                if (size > MAX_BYTES) throw new IOException("too large");
                out.write(buf, 0, r);
            }
        } catch (IOException | SecurityException e) {
            //noinspection ResultOfMethodCallIgnored
            bytes.delete();
            return null;
        }
        try {
            JSONObject meta = new JSONObject()
                .put("id", id)
                .put("kind", "image")
                .put("source", source)
                .put("name", name == null ? "" : name)
                .put("mime", mime)
                .put("size", size)
                .put("at", System.currentTimeMillis());
            write(id, meta);
        } catch (JSONException | IOException e) {
            //noinspection ResultOfMethodCallIgnored
            bytes.delete();
            return null;
        }
        return id;
    }

    String takeText(String text, String subject) {
        String id = newId();
        try {
            JSONObject meta = new JSONObject()
                .put("id", id)
                .put("kind", "text")
                .put("source", "share")
                .put("text", text.length() > MAX_TEXT ? text.substring(0, MAX_TEXT) : text)
                .put("subject", subject == null ? "" : subject.substring(0, Math.min(subject.length(), 500)))
                .put("at", System.currentTimeMillis());
            write(id, meta);
            return id;
        } catch (JSONException | IOException e) {
            return null;
        }
    }

    /** Everything waiting, oldest first. */
    List<JSONObject> pending() {
        List<JSONObject> out = new ArrayList<>();
        File[] files = dir.listFiles((d, n) -> n.endsWith(".json"));
        if (files == null) return out;
        Arrays.sort(files, (a, b) -> a.getName().compareTo(b.getName()));
        for (File f : files) {
            try {
                out.add(new JSONObject(new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8)));
            } catch (IOException | JSONException e) {
                //noinspection ResultOfMethodCallIgnored
                f.delete();
            }
        }
        return out;
    }

    /** The file of a picture, if the id is one of ours. */
    File fileOf(String id) {
        if (!isId(id)) return null;
        File f = new File(dir, id + ".bin");
        return f.isFile() ? f : null;
    }

    void done(String id) {
        if (!isId(id)) return;
        //noinspection ResultOfMethodCallIgnored
        new File(dir, id + ".json").delete();
        //noinspection ResultOfMethodCallIgnored
        new File(dir, id + ".bin").delete();
    }

    private void write(String id, JSONObject meta) throws IOException {
        // Written beside, then moved: a half-written note never shows up as something waiting.
        File tmp = new File(dir, id + ".tmp"), to = new File(dir, id + ".json");
        try (OutputStream out = new FileOutputStream(tmp)) {
            out.write(meta.toString().getBytes(StandardCharsets.UTF_8));
        }
        if (!tmp.renameTo(to)) throw new IOException("rename");
    }

    private String nameOf(Uri uri) {
        try (Cursor c = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                String n = c.getString(0);
                if (n != null) return n.replaceAll("[\\\\/\\x00-\\x1f]", "_");
            }
        } catch (RuntimeException ignored) {
            // Some providers answer nothing; the page names it.
        }
        return null;
    }

    private static String mimeFromName(String name) {
        if (name == null) return null;
        String n = name.toLowerCase(Locale.ROOT);
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "image/jpeg";
        if (n.endsWith(".webp")) return "image/webp";
        if (n.endsWith(".gif")) return "image/gif";
        return null;
    }

    /** Sorts by time, so pending() is oldest first. */
    private static String newId() {
        return String.format(Locale.ROOT, "%013d-%s", System.currentTimeMillis(), UUID.randomUUID().toString().substring(0, 8));
    }

    private static boolean isId(String id) {
        return id != null && id.matches("^[0-9]{13}-[0-9a-f]{8}$");
    }
}
