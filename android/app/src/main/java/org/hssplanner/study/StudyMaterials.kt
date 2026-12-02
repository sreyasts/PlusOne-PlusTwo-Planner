package org.hssplanner.study

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException

internal enum class PdfOpenResult { OPENED, NO_VIEWER, UNAVAILABLE }

internal suspend fun Context.openChapterNotes(chapter: Int): PdfOpenResult {
    if (chapter !in 1..12) return PdfOpenResult.UNAVAILABLE
    val uri = try {
        chapterNotesUri(chapter)
    } catch (_: IOException) {
        return PdfOpenResult.UNAVAILABLE
    }
    return try {
        startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/pdf")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
        PdfOpenResult.OPENED
    } catch (_: ActivityNotFoundException) {
        PdfOpenResult.NO_VIEWER
    }
}

private suspend fun Context.chapterNotesUri(chapter: Int): Uri = withContext(Dispatchers.IO) {
    val name = "chapter-${chapter.toString().padStart(2, '0')}.pdf"
    val directory = File(cacheDir, "plus-two-cs").apply { mkdirs() }
    val file = File(directory, name)
    val staging = File.createTempFile("notes-", ".pdf", directory)
    try {
        assets.open("plus-two-cs/$name").use { input -> staging.outputStream().use(input::copyTo) }
        if (!staging.renameTo(file) && !file.isFile) throw IOException("Could not cache chapter notes")
    } finally {
        staging.delete()
    }
    FileProvider.getUriForFile(this@chapterNotesUri, "$packageName.study-materials", file)
}
