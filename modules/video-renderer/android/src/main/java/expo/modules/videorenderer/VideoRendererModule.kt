package expo.modules.videorenderer

import android.net.Uri
import android.media.MediaExtractor
import android.media.MediaMuxer
import java.nio.ByteBuffer
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.audio.SpeedProvider
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Brightness
import androidx.media3.effect.Contrast
import androidx.media3.effect.HslAdjustment
import androidx.media3.effect.MatrixTransformation
import androidx.media3.effect.RgbFilter
import androidx.media3.effect.ScaleAndRotateTransformation
import androidx.media3.common.Effects
import android.graphics.Matrix
import kotlin.math.max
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
          val visualEffects = mutableListOf<androidx.media3.common.Effect>()
          val effect = clip["videoEffect"] as? Map<*, *>
          val effectId = effect?.get("id") as? String
          val intensity = ((effect?.get("intensity") as? Number)?.toFloat() ?: 100f).coerceIn(0f, 100f) / 100f
          when (effectId) {
            "grayscale" -> visualEffects.add(HslAdjustment.Builder().adjustSaturation(-100f * intensity).build())
            "sepia" -> {
              visualEffects.add(HslAdjustment.Builder().adjustSaturation(-35f * intensity).adjustHue(28f * intensity).adjustLightness(4f * intensity).build())
            }
            "invert" -> visualEffects.add(RgbFilter.createInvertedFilter())
            "brightness" -> visualEffects.add(Brightness(0.65f * intensity))
            "contrast" -> visualEffects.add(Contrast(0.65f * intensity))
            "saturation" -> visualEffects.add(HslAdjustment.Builder().adjustSaturation(65f * intensity).build())
            "warm" -> visualEffects.add(HslAdjustment.Builder().adjustHue(14f * intensity).adjustLightness(3f * intensity).build())
            "cool" -> visualEffects.add(HslAdjustment.Builder().adjustHue(-14f * intensity).adjustLightness(-2f * intensity).build())
          }
          val adjustments = clip["colorAdjustments"] as? Map<*, *> ?: emptyMap<Any, Any>()
          val brightness = ((adjustments["brightness"] as? Number)?.toFloat() ?: 0f).coerceIn(-100f,100f)
          val contrast = ((adjustments["contrast"] as? Number)?.toFloat() ?: 0f).coerceIn(-100f,100f)
          val saturation = ((adjustments["saturation"] as? Number)?.toFloat() ?: 0f).coerceIn(-100f,100f)
          val temperature = ((adjustments["temperature"] as? Number)?.toFloat() ?: 0f).coerceIn(-100f,100f)
          val tint = ((adjustments["tint"] as? Number)?.toFloat() ?: 0f).coerceIn(-100f,100f)
          if (brightness != 0f) visualEffects.add(Brightness(brightness / 100f))
          if (contrast != 0f) visualEffects.add(Contrast(contrast / 100f))
          if (saturation != 0f || temperature != 0f || tint != 0f) {
            visualEffects.add(HslAdjustment.Builder().adjustSaturation(saturation).adjustHue((temperature * 0.35f) + (tint * 0.15f)).build())
          }
          val animation = clip["videoAnimation"] as? Map<*, *>
          val animationId = animation?.get("id") as? String
          val animationDurationUs = (((animation?.get("durationMs") as? Number)?.toLong() ?: 1000L).coerceAtLeast(200L)) * 1000L
          if (animationId != null) {
            visualEffects.add(MatrixTransformation { timeUs ->
              val progress = (timeUs.toFloat() / animationDurationUs.toFloat()).coerceIn(0f, 1f)
              val matrix = Matrix()
              when (animationId) {
                "zoomIn" -> { val scale = 1f + 0.22f * (1f - progress); matrix.setScale(scale, scale) }
                "zoomOut" -> { val scale = 1f + 0.22f * progress; matrix.setScale(scale, scale) }
                "slideLeft" -> matrix.setTranslate(-0.22f * (1f-progress), 0f)
                "slideRight" -> matrix.setTranslate(0.22f * (1f-progress), 0f)
                "rotate" -> matrix.setRotate(12f * (1f-progress))
                "fadeIn" -> { val scale = 0.82f + 0.18f * progress; matrix.setScale(scale, scale) }
                "fadeOut" -> { val scale = 1f - 0.12f * progress; matrix.setScale(scale, scale) }
                "pulse" -> { val scale=1f+0.08f*kotlin.math.sin(progress*6.28318f); matrix.setScale(scale,scale) }
                "bounce" -> matrix.setTranslate(0f, -0.12f*kotlin.math.abs(kotlin.math.sin(progress*6.28318f))*(1f-progress))
                "shake" -> matrix.setTranslate(0.025f*kotlin.math.sin(progress*50f)*(1f-progress),0f)
                else -> matrix
              }
              matrix
            })
          }
          val editedBuilder = EditedMediaItem.Builder(mediaBuilder.build())
          val speed = ((clip["speed"] as? Number)?.toFloat() ?: 1f).coerceIn(0.25f, 4f)
          if (speed != 1f) {
            editedBuilder.setSpeed(object : SpeedProvider {
              override fun getSpeed(timeUs: Long): Float = speed
              override fun getNextSpeedChangeTimeUs(timeUs: Long): Long = C.TIME_UNSET
            })
          }
          if (visualEffects.isNotEmpty()) editedBuilder.setEffects(Effects(emptyList(), visualEffects))
          editedBuilder.build()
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