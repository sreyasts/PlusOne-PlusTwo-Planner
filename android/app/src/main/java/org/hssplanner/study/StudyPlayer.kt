package org.hssplanner.study

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import java.util.Locale

internal fun Int.studyTimestamp(): String {
    val hours = this / 3600
    val minutes = (this / 60) % 60
    val seconds = this % 60
    return if (hours > 0) String.format(Locale.ROOT, "%d:%02d:%02d", hours, minutes, seconds)
    else String.format(Locale.ROOT, "%d:%02d", minutes, seconds)
}

internal fun Context.openHttps(uri: Uri): Boolean {
    if (uri.scheme != "https" || uri.host.isNullOrBlank()) return false
    return try {
        startActivity(Intent(Intent.ACTION_VIEW, uri))
        true
    } catch (_: ActivityNotFoundException) {
        false
    }
}

internal fun Context.openYouTube(video: StudyVideo): Boolean =
    openHttps(Uri.parse("https://www.youtube.com/watch").buildUpon()
        .appendQueryParameter("v", video.id)
        .appendQueryParameter("t", "${video.start}s")
        .build())

@SuppressLint("SetJavaScriptEnabled") // The official player needs JavaScript. This view has no native bridge.
@Composable
internal fun StudyPlayer(video: StudyVideo, close: () -> Unit, onError: () -> Unit) {
    val context = LocalContext.current
    AlertDialog(
        onDismissRequest = close,
        title = { Text("Watch ${video.start.studyTimestamp()} to ${video.end.studyTimestamp()}") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(video.channel, style = MaterialTheme.typography.labelLarge)
                AndroidView(
                    modifier = Modifier.fillMaxWidth().heightIn(min = 210.dp),
                    factory = { activity ->
                        val referrer = "https://${activity.packageName}"
                        WebView(activity).apply {
                            settings.javaScriptEnabled = true
                            settings.allowFileAccess = false
                            settings.allowContentAccess = false
                            settings.mediaPlaybackRequiresUserGesture = false
                            webViewClient = object : WebViewClient() {
                                override fun shouldOverrideUrlLoading(
                                    view: WebView, request: WebResourceRequest,
                                ): Boolean {
                                    return request.isForMainFrame
                                }
                            }
                            loadDataWithBaseURL(referrer, playerPage(video, referrer), "text/html", "UTF-8", null)
                        }
                    },
                    onRelease = { player ->
                        player.stopLoading()
                        player.destroy()
                    },
                )
                Text("Use Open in YouTube if this player can’t load the lesson.")
            }
        },
        confirmButton = { TextButton(onClick = close) { Text("Back to study") } },
        dismissButton = {
            TextButton(onClick = { if (context.openYouTube(video)) close() else onError() }) {
                Text("Open in YouTube")
            }
        },
    )
}

private fun playerPage(video: StudyVideo, origin: String): String {
    val playerUrl = Uri.parse("https://www.youtube-nocookie.com/embed/${video.id}").buildUpon()
        .appendQueryParameter("start", video.start.toString())
        .appendQueryParameter("end", video.end.toString())
        .appendQueryParameter("enablejsapi", "1")
        .appendQueryParameter("origin", origin)
        .appendQueryParameter("playsinline", "1")
        .appendQueryParameter("autoplay", "1")
        .build().toString().replace("&", "&amp;")
    return """
        <!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">
        <meta name="referrer" content="strict-origin-when-cross-origin">
        <style>html,body,iframe { margin:0; width:100%; height:100%; border:0; background:#14161a }
        iframe {display:block}</style></head><body>
        <iframe id="lesson" src="$playerUrl" title="YouTube lesson"
          allow="autoplay; encrypted-media; picture-in-picture"></iframe>
        <script src="https://www.youtube.com/iframe_api"></script>
        <script>
          function onYouTubeIframeAPIReady() {
            new YT.Player('lesson', {events: {onReady: function(event) {
              const player = event.target;
              window.setInterval(function () {
                if (player.getPlayerState() === YT.PlayerState.PLAYING &&
                    player.getCurrentTime() >= ${video.end}) player.pauseVideo();
              }, 250);
            }}});
          }
        </script></body></html>
    """.trimIndent()
}
