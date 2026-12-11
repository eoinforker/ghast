package app.ghast.mobile

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.util.UUID

/**
 * Receives Android system share intents (`ACTION_SEND` and `ACTION_SEND_MULTIPLE`)
 * for images, videos, URLs, and plain text, stages any transient `content://`
 * media into Ghast's private cache, and forwards cleanly into `MainActivity`
 * targeting Ghast's `/app/?share=...` and `ghast://share?...` handlers.
 *
 * Copy to:
 *   mobile/android/app/src/main/java/app/ghast/mobile/ShareReceiverActivity.kt
 */
class ShareReceiverActivity : AppCompatActivity() {

    companion object {
        const val EXTRA_WEB_SHARE_PATH = "app.ghast.mobile.EXTRA_WEB_SHARE_PATH"
        const val EXTRA_SHARE_BATCH_ID = "app.ghast.mobile.EXTRA_SHARE_BATCH_ID"

        private const val SHARE_CACHE_DIR = "ghast-share"
        private const val MAX_SHARED_FILES = 12
        private const val MAX_FILE_BYTES = 50L * 1024L * 1024L // 50 MB per item
        private const val MAX_TEXT_LENGTH = 4000
        private val URL_REGEX = Regex("""https?://[^\s<>"']+[^\s<>"'.,;:!?)\]]""", RegexOption.IGNORE_CASE)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        handleShareIntent(intent)
        finish()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleShareIntent(intent)
        finish()
    }

    private fun handleShareIntent(incoming: Intent?) {
        if (incoming == null) return
        val action = incoming.action ?: return
        if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) return

        val rawTitle = (
            incoming.getStringExtra(Intent.EXTRA_SUBJECT)
                ?: incoming.getStringExtra(Intent.EXTRA_TITLE)
                ?: ""
            ).trim().take(300)

        val rawText = (incoming.getStringExtra(Intent.EXTRA_TEXT) ?: "").trim().take(MAX_TEXT_LENGTH)
        val extracted = splitUrlAndText(rawText)

        val streamUris = extractStreamUris(incoming, action)
        val batchId = UUID.randomUUID().toString()
        val stagedFiles = if (streamUris.isNotEmpty()) stageMediaFiles(batchId, streamUris) else emptyList()

        val queryBuilder = Uri.Builder()
            .appendQueryParameter("share", "1")
            .appendQueryParameter("source", "android-intent")

        if (rawTitle.isNotEmpty()) {
            queryBuilder.appendQueryParameter("title", rawTitle)
        }
        if (extracted.url.isNotEmpty()) {
            queryBuilder.appendQueryParameter("url", extracted.url)
        }
        if (extracted.text.isNotEmpty()) {
            queryBuilder.appendQueryParameter("text", extracted.text)
        }
        if (stagedFiles.isNotEmpty()) {
            queryBuilder.appendQueryParameter("batch", batchId)
            queryBuilder.appendQueryParameter("files", stagedFiles.size.toString())
            // Pass staged file paths so the WebView can resolve them via Capacitor.convertFileSrc()
            val paths = JSONArray()
            stagedFiles.forEach { paths.put(it.absolutePath) }
            queryBuilder.appendQueryParameter("media", paths.toString())
        }

        val encodedQuery = queryBuilder.build().encodedQuery.orEmpty()
        val webSharePath = "/app/?$encodedQuery"
        val deepLinkUri = Uri.parse("ghast://share?$encodedQuery")

        val forwardIntent = Intent(this, MainActivity::class.java).apply {
            this.action = Intent.ACTION_VIEW
            this.data = deepLinkUri
            putExtra(EXTRA_WEB_SHARE_PATH, webSharePath)
            if (stagedFiles.isNotEmpty()) {
                putExtra(EXTRA_SHARE_BATCH_ID, batchId)
            }
            addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP
            )
        }
        startActivity(forwardIntent)
    }

    private data class SplitText(val url: String, val text: String)

    private fun splitUrlAndText(raw: String): SplitText {
        if (raw.isEmpty()) return SplitText("", "")
        val match = URL_REGEX.find(raw) ?: return SplitText("", raw)
        val url = match.value
        val remainder = raw
            .replaceFirst(url, "")
            .replace(Regex("""\s+"""), " ")
            .trim()
            .trimEnd(':', '-', '—', '–', ' ')
        return SplitText(url = url, text = remainder)
    }

    private fun extractStreamUris(intent: Intent, action: String): List<Uri> {
        val uris = mutableListOf<Uri>()
        if (action == Intent.ACTION_SEND) {
            getParcelableUri(intent, Intent.EXTRA_STREAM)?.let { uris.add(it) }
        } else if (action == Intent.ACTION_SEND_MULTIPLE) {
            getParcelableUriList(intent, Intent.EXTRA_STREAM)?.let { uris.addAll(it) }
        }
        return uris.take(MAX_SHARED_FILES)
    }

    @Suppress("DEPRECATION")
    private fun getParcelableUri(intent: Intent, key: String): Uri? {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(key, Uri::class.java)
        } else {
            intent.getParcelableExtra(key)
        }
    }

    @Suppress("DEPRECATION")
    private fun getParcelableUriList(intent: Intent, key: String): ArrayList<Uri>? {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableArrayListExtra(key, Uri::class.java)
        } else {
            intent.getParcelableArrayListExtra(key)
        }
    }

    private fun stageMediaFiles(batchId: String, uris: List<Uri>): List<File> {
        val batchDir = File(File(cacheDir, SHARE_CACHE_DIR), batchId).apply { mkdirs() }
        val manifestItems = JSONArray()
        val staged = mutableListOf<File>()

        uris.forEachIndexed { index, uri ->
            try {
                val mimeType = contentResolver.getType(uri) ?: "application/octet-stream"
                if (!mimeType.startsWith("image/") && !mimeType.startsWith("video/")) {
                    return@forEachIndexed
                }

                val displayName = resolveDisplayName(uri, mimeType, index)
                val destFile = File(batchDir, displayName)
                var copiedBytes = 0L

                contentResolver.openInputStream(uri)?.use { input ->
                    FileOutputStream(destFile).use { output ->
                        val buffer = ByteArray(16 * 1024)
                        while (true) {
                            val read = input.read(buffer)
                            if (read <= 0) break
                            copiedBytes += read
                            if (copiedBytes > MAX_FILE_BYTES) {
                                destFile.delete()
                                return@forEachIndexed
                            }
                            output.write(buffer, 0, read)
                        }
                    }
                } ?: return@forEachIndexed

                if (copiedBytes > 0) {
                    staged.add(destFile)
                    manifestItems.put(
                        JSONObject().apply {
                            put("name", displayName)
                            put("mime", mimeType)
                            put("path", destFile.absolutePath)
                            put("bytes", copiedBytes)
                        }
                    )
                }
            } catch (_: Exception) {
                // Skip unreadable URIs without aborting the rest of the shared batch.
            }
        }

        if (staged.isNotEmpty()) {
            val manifest = JSONObject().apply {
                put("batchId", batchId)
                put("createdAt", System.currentTimeMillis())
                put("files", manifestItems)
            }
            File(batchDir, "manifest.json").writeText(manifest.toString())
        }
        return staged
    }

    private fun resolveDisplayName(uri: Uri, mimeType: String, index: Int): String {
        var name: String? = null
        contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) {
                val col = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (col >= 0) name = cursor.getString(col)
            }
        }
        val sanitized = (name ?: "")
            .replace(Regex("""[^a-zA-Z0-9._-]+"""), "-")
            .trim('-')

        if (sanitized.isNotEmpty() && sanitized.contains('.')) {
            return "${index}_$sanitized"
        }

        val ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(mimeType)
            ?: if (mimeType.startsWith("video/")) "mp4" else "jpg"
        return "shared_${index}.$ext"
    }
}
