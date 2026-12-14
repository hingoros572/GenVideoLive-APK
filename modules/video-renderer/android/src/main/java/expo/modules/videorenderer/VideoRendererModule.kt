package expo.modules.videorenderer

import android.net.Uri
import android.media.MediaExtractor
import android.media.MediaMuxer
import java.nio.ByteBuffer
import androidx.media3.common.MediaItem
import androidx.media3.common.util.UnstableApi
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import java.io.File

@UnstableApi
class VideoRendererModule : Module() {
  private var activeTransformer: Transformer? = null

  override fun definition() = ModuleDefinition {
    Name("VideoRenderer")

    AsyncFunction("exportComposition") {
      clips: List<Map<String, Any?>>,
      backgroundAudioUri: String?,
      outputName: String,
      promise: Promise ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android application context available nahi hai.")

      if (activeTransformer != null) {
        promise.reject("E_EXPORT_BUSY", "Pehle wala export abhi chal raha hai.", null)
        return@AsyncFunction
      }
      if (clips.isEmpty()) {
        promise.reject("E_NO_CLIPS", "Export ke liye kam az kam aik video clip zaroori hai.", null)
        return@AsyncFunction
      }

      val editedVideos = try {
        clips.mapIndexed { index, clip ->
          val uriValue = clip["uri"] as? String
            ?: throw IllegalArgumentException("Clip ${index + 1} ka URI missing hai.")
          val startMs = (clip["sourceStartMs"] as? Number)?.toLong()?.coerceAtLeast(0L) ?: 0L
          val endMs = (clip["sourceEndMs"] as? Number)?.toLong()
          val mediaBuilder = MediaItem.Builder().setUri(Uri.parse(uriValue))
          if (endMs != null && endMs > startMs) {
            mediaBuilder.setClippingConfiguration(
              MediaItem.ClippingConfiguration.Builder()
                .setStartPositionMs(startMs)
                .setEndPositionMs(endMs)
                .build()
            )
          }
          EditedMediaItem.Builder(mediaBuilder.build()).build()
        }
      } catch (error: Exception) {
        promise.reject("E_INVALID_CLIP", error.message ?: "Video clip data durust nahi.", error)
        return@AsyncFunction
      }

      val videoSequence = EditedMediaItemSequence.withAudioAndVideoFrom(editedVideos)
      val composition = if (!backgroundAudioUri.isNullOrBlank()) {
        val audioItem = EditedMediaItem.Builder(MediaItem.fromUri(backgroundAudioUri)).build()
        // withAudioFrom() returns an EditedMediaItemSequence directly; it is not a builder.
        val audioSequence = EditedMediaItemSequence.withAudioFrom(listOf(audioItem))
        Composition.Builder(videoSequence, audioSequence).build()
      } else {
        Composition.Builder(videoSequence).build()
      }

      val safeName = outputName.replace(Regex("[^A-Za-z0-9._-]"), "_")
        .removeSuffix(".mp4").ifBlank { "gen_video_export" }
      val outputFile = File(context.cacheDir, "$safeName-${System.currentTimeMillis()}.mp4")

      val listener = object : Transformer.Listener {
        override fun onCompleted(composition: Composition, exportResult: ExportResult) {
          activeTransformer = null
          promise.resolve(Uri.fromFile(outputFile).toString())
        }

        override fun onError(
          composition: Composition,
          exportResult: ExportResult,
          exportException: ExportException
        ) {
          activeTransformer = null
          if (outputFile.exists()) outputFile.delete()
          promise.reject("E_MEDIA3_EXPORT", exportException.message ?: "Media3 export fail ho gaya.", exportException)
        }
      }

      try {
        val transformer = Transformer.Builder(context).addListener(listener).build()
        activeTransformer = transformer
        transformer.start(composition, outputFile.absolutePath)
      } catch (error: Exception) {
        activeTransformer = null
        if (outputFile.exists()) outputFile.delete()
        promise.reject("E_MEDIA3_START", error.message ?: "Native export start nahi ho saka.", error)
      }
    }.runOnQueue(Queues.MAIN)


    AsyncFunction("extractAudioFromVideo") {
      sourceUri: String,
      outputName: String,
      promise: Promise ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android application context available nahi hai.")
      val extractor = MediaExtractor()
      var muxer: MediaMuxer? = null
      var outputFile: File? = null
      try {
        extractor.setDataSource(context, Uri.parse(sourceUri), null)
        var audioTrackIndex = -1
        for (index in 0 until extractor.trackCount) {
          val format = extractor.getTrackFormat(index)
          val mime = format.getString(android.media.MediaFormat.KEY_MIME) ?: continue
          if (mime.startsWith("audio/")) {
            audioTrackIndex = index
            break
          }
        }
        if (audioTrackIndex < 0) throw IllegalArgumentException("Is video mein audio track nahi mili.")
        val safeName = outputName.replace(Regex("[^A-Za-z0-9._-]"), "_").ifBlank { "extracted_audio" }
        outputFile = File(context.cacheDir, "$safeName-${System.currentTimeMillis()}.m4a")
        muxer = MediaMuxer(outputFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        extractor.selectTrack(audioTrackIndex)
        val outputTrack = muxer.addTrack(extractor.getTrackFormat(audioTrackIndex))
        muxer.start()
        val maxInputSize = try {
          extractor.getTrackFormat(audioTrackIndex).getInteger(android.media.MediaFormat.KEY_MAX_INPUT_SIZE).coerceAtLeast(256 * 1024)
        } catch (_: Exception) { 1024 * 1024 }
        val buffer = ByteBuffer.allocate(maxInputSize)
        val info = android.media.MediaCodec.BufferInfo()
        while (true) {
          buffer.clear()
          val sampleSize = extractor.readSampleData(buffer, 0)
          if (sampleSize < 0) break
          info.offset = 0
          info.size = sampleSize
          info.presentationTimeUs = extractor.sampleTime
          info.flags = extractor.sampleFlags
          muxer.writeSampleData(outputTrack, buffer, info)
          if (!extractor.advance()) break
        }
        muxer.stop()
        muxer.release()
        muxer = null
        extractor.release()
        promise.resolve(Uri.fromFile(outputFile).toString())
      } catch (error: Exception) {
        try { muxer?.stop() } catch (_: Exception) {}
        try { muxer?.release() } catch (_: Exception) {}
        try { extractor.release() } catch (_: Exception) {}
        outputFile?.let { if (it.exists()) it.delete() }
        promise.reject("E_AUDIO_EXTRACT", error.message ?: "Video se audio extract nahi ho saki.", error)
      }
    }.runOnQueue(Queues.DEFAULT)

    AsyncFunction("cancelExport") {
      val transformer = activeTransformer ?: return@AsyncFunction false
      transformer.cancel()
      activeTransformer = null
      true
    }.runOnQueue(Queues.MAIN)
  }
}