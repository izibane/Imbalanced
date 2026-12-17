package app.imbalanced.compressor;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import androidx.activity.result.ActivityResult;
import androidx.documentfile.provider.DocumentFile;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * System document picker. The WebView file input cannot select a folder, and
 * multiple audio selection is unreliable when the accept list is long.
 */
@CapacitorPlugin(name = "AudioPicker")
public class AudioPickerPlugin extends Plugin {
    private static final String[] AUDIO_EXTENSIONS = {
        "wav", "mp3", "flac", "ogg", "oga", "opus", "m4a", "aac", "aiff", "aif", "webm", "caf",
    };

    @PluginMethod
    public void pickFiles(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        intent.putExtra(
            Intent.EXTRA_MIME_TYPES,
            new String[] {
                "audio/*",
                "application/ogg",
                "application/x-flac",
                "audio/flac",
                "audio/mp4",
                "audio/mpeg",
                "audio/wav",
                "audio/x-wav",
                "audio/ogg",
                "audio/webm",
                "audio/aac",
                "audio/aiff",
                "audio/x-aiff",
            }
        );
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "onFilesPicked");
    }

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "onFolderPicked");
    }

    @ActivityCallback
    private void onFilesPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            resolveCancelled(call);
            return;
        }
        List<Uri> uris = urisFromIntent(result.getData());
        execute(() -> resolveCopied(call, uris));
    }

    @ActivityCallback
    private void onFolderPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            resolveCancelled(call);
            return;
        }
        Uri tree = result.getData().getData();
        try {
            getContext()
                .getContentResolver()
                .takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (SecurityException ignored) {
            /* The temporary grant is enough to copy the files now. */
        }
        execute(() -> {
            DocumentFile root = DocumentFile.fromTreeUri(getContext(), tree);
            List<Uri> uris = new ArrayList<>();
            if (root != null) collectAudio(root, uris);
            resolveCopied(call, uris);
        });
    }

    private void resolveCancelled(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    private void resolveCopied(PluginCall call, List<Uri> uris) {
        int requested = call.getInt("threads", 4);
        int threads = Math.max(1, Math.min(requested, 8));
        int total = uris.size();
        JSObject[] slots = new JSObject[total];
        AtomicInteger done = new AtomicInteger();
        int poolSize = total == 0 ? 1 : Math.min(threads, total);
        ExecutorService pool = Executors.newFixedThreadPool(poolSize);
        List<Future<?>> jobs = new ArrayList<>();
        for (int i = 0; i < total; i++) {
            final int index = i;
            final Uri uri = uris.get(i);
            jobs.add(
                pool.submit(() -> {
                    try {
                        slots[index] = copyToCache(uri);
                    } catch (Exception ignored) {
                        slots[index] = null;
                    }
                    JSObject event = new JSObject();
                    event.put("done", done.incrementAndGet());
                    event.put("total", total);
                    notifyListeners("progress", event);
                })
            );
        }
        for (Future<?> job : jobs) {
            try {
                job.get();
            } catch (Exception ignored) {
                /* The slot stays empty and that song is skipped. */
            }
        }
        pool.shutdown();
        JSArray files = new JSArray();
        for (JSObject item : slots) {
            if (item != null) files.put(item);
        }
        JSObject ret = new JSObject();
        ret.put("files", files);
        call.resolve(ret);
    }

    private List<Uri> urisFromIntent(Intent data) {
        List<Uri> uris = new ArrayList<>();
        ClipData clip = data.getClipData();
        if (clip != null) {
            for (int i = 0; i < clip.getItemCount(); i++) uris.add(clip.getItemAt(i).getUri());
        } else if (data.getData() != null) {
            uris.add(data.getData());
        }
        return uris;
    }

    private void collectAudio(DocumentFile node, List<Uri> uris) {
        if (node.isDirectory()) {
            DocumentFile[] children = node.listFiles();
            if (children == null) return;
            for (DocumentFile child : children) collectAudio(child, uris);
            return;
        }
        if (isAudio(node)) uris.add(node.getUri());
    }

    private boolean isAudio(DocumentFile file) {
        String mime = file.getType();
        if (mime != null && mime.startsWith("audio/")) return true;
        String name = file.getName();
        if (name == null) return false;
        String lower = name.toLowerCase(Locale.US);
        for (String extension : AUDIO_EXTENSIONS) {
            if (lower.endsWith("." + extension)) return true;
        }
        return false;
    }

    private JSObject copyToCache(Uri uri) throws Exception {
        String name = displayName(uri);
        File dir = new File(getContext().getCacheDir(), "picked");
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IllegalStateException("cache");
        File dest = File.createTempFile("song-", "-" + safeName(name), dir);
        try (InputStream in = getContext().getContentResolver().openInputStream(uri)) {
            if (in == null) return null;
            try (OutputStream out = new FileOutputStream(dest)) {
                byte[] buffer = new byte[65536];
                int read;
                while ((read = in.read(buffer)) >= 0) out.write(buffer, 0, read);
            }
        }
        JSObject item = new JSObject();
        item.put("name", name);
        item.put("path", dest.getAbsolutePath());
        return item;
    }

    private String displayName(Uri uri) {
        String name = null;
        try (Cursor cursor = getContext().getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) name = cursor.getString(0);
        } catch (Exception ignored) {
            name = null;
        }
        if (name == null || name.isEmpty()) {
            DocumentFile doc = DocumentFile.fromSingleUri(getContext(), uri);
            if (doc != null) name = doc.getName();
        }
        return name == null || name.isEmpty() ? "audio" : name;
    }

    private String safeName(String name) {
        String cleaned = name.replaceAll("[\\\\/\\r\\n]", "_");
        if (cleaned.length() > 80) cleaned = cleaned.substring(cleaned.length() - 80);
        return cleaned.isEmpty() ? "audio" : cleaned;
    }
}
