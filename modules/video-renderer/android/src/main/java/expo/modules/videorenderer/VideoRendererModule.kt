package expo.modules.videorenderer

import android.net.Uri
import android.media.MediaExtractor
import android.media.MediaMuxer
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Shader
import java.util.Random
import java.nio.ByteBuffer
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.audio.SpeedProvider
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Brightness
import androidx.media3.effect.Contrast
import androidx.media3.effect.HslAdjustment
import androidx.media3.effect.GaussianBlur
import androidx.media3.effect.GaussianBlurWithFrameOverlaid
import androidx.media3.effect.BitmapOverlay
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.TextureOverlay
import androidx.media3.effect.MatrixTransformation
import androidx.media3.effect.RgbFilter
import androidx.media3.effect.ScaleAndRotateTransformation
import android.graphics.Matrix
import kotlin.math.max
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import java.io.File


private fun createVisualLayerOverlay(toolId: String, intensity: Float): TextureOverlay? {
  val amount = intensity.coerceIn(0f, 1f)
  if (amount <= 0f) return null
  val size = 512
  val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
  val canvas = Canvas(bitmap)
  val paint = Paint(Paint.ANTI_ALIAS_FLAG)
  when (toolId) {
    "vignette" -> {
      val alpha = (190f * amount).toInt().coerceIn(0, 190)
      paint.shader = RadialGradient(256f, 256f, 365f,
        intArrayOf(Color.TRANSPARENT, Color.argb(alpha, 0, 0, 0)),
        floatArrayOf(0.38f, 1f), Shader.TileMode.CLAMP)
      canvas.drawRect(0f, 0f, size.toFloat(), size.toFloat(), paint)
    }
    "grain" -> {
      val random = Random(73421L)
      val pixels = IntArray(size * size)
      val alpha = (amount * 64f).toInt().coerceIn(0, 64)
      for (i in pixels.indices) {
        val shade = if (random.nextBoolean()) 255 else 0
        pixels[i] = Color.argb(alpha, shade, shade, shade)
      }
      bitmap.setPixels(pixels, 0, size, 0, 0, size, size)
    }
    "glitch" -> {
      val random = Random(9031L)
      repeat(14) {
        val y = random.nextInt(size).toFloat()
        val h = (2 + random.nextInt(12)).toFloat()
        val alpha = (amount * (55 + random.nextInt(90))).toInt().coerceIn(0, 145)
        paint.color = if (it % 2 == 0) Color.argb(alpha, 255, 35, 150) else Color.argb(alpha, 20, 220, 255)
        val x = random.nextInt(150).toFloat()
        canvas.drawRect(x, y, (size - random.nextInt(100)).toFloat(), y + h, paint)
      }
    }
    "lensFlare" -> {
      val alpha = (150f * amount).toInt().coerceIn(0, 150)
      paint.shader = RadialGradient(365f, 145f, 185f,
        intArrayOf(Color.argb(alpha, 255, 244, 205), Color.argb(alpha / 3, 255, 190, 90), Color.TRANSPARENT),
        floatArrayOf(0f, 0.24f, 1f), Shader.TileMode.CLAMP)
      canvas.drawRect(0f, 0f, size.toFloat(), size.toFloat(), paint)
    }
    else -> { bitmap.recycle(); return null }
  }
  return BitmapOverlay.createStaticBitmapOverlay(bitmap)
}

@UnstableApi
class VideoRendererModule : Module() {
  private var activeTransformer: Transformer? = null

  override fun definition() = ModuleDefinition {
    Name("VideoRenderer")

    AsyncFunction("exportComposition") {
      clips: List<Map<String, Any?>>,
      backgroundAudioUri: String?,
      outputName: String,
      visualLayers: List<Map<String, Any?>>,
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
        clips.flatMapIndexed { index, clip ->
          val uriValue = clip["uri"] as? String ?: throw IllegalArgumentException("Clip ${index + 1} ka URI missing hai.")
          val sourceStartMs = (clip["sourceStartMs"] as? Number)?.toLong()?.coerceAtLeast(0L) ?: 0L
          val sourceEndMs = (clip["sourceEndMs"] as? Number)?.toLong() ?: throw IllegalArgumentException("Clip duration missing hai.")
          val timelineStartMs = (clip["timelineStartMs"] as? Number)?.toLong() ?: 0L
          val durationMs = (clip["durationMs"] as? Number)?.toLong()?.coerceAtLeast(1L) ?: (sourceEndMs-sourceStartMs)
          val speed = ((clip["speed"] as? Number)?.toFloat() ?: 1f).coerceIn(0.25f,4f)
          val boundaries = sortedSetOf(0L,durationMs)
          visualLayers.forEach { layer ->
            val layerStart = (layer["startMs"] as? Number)?.toLong() ?: 0L
            val layerEnd = (layer["endMs"] as? Number)?.toLong() ?: 0L
            val localStart = (layerStart-timelineStartMs).coerceIn(0L,durationMs)
            val localEnd = (layerEnd-timelineStartMs).coerceIn(0L,durationMs)
            if (localEnd > localStart) { boundaries.add(localStart); boundaries.add(localEnd) }
          }
          val points = boundaries.toList()
          points.zipWithNext().map { (segmentStartMs, segmentEndMs) ->
            val segmentTimelineStart = timelineStartMs + segmentStartMs
            val segmentTimelineEnd = timelineStartMs + segmentEndMs
            val activeLayers = visualLayers.filter { layer ->
              val layerStart = (layer["startMs"] as? Number)?.toLong() ?: 0L
              val layerEnd = (layer["endMs"] as? Number)?.toLong() ?: 0L
              layer["enabled"] != false && layerStart <= segmentTimelineStart && layerEnd >= segmentTimelineEnd
            }
            val segmentSourceStart = sourceStartMs + (segmentStartMs * speed).toLong()
            val segmentSourceEnd = minOf(sourceEndMs, sourceStartMs + (segmentEndMs * speed).toLong())
            if (segmentSourceEnd <= segmentSourceStart) throw IllegalArgumentException("Clip segment ki trim range durust nahi.")
            val mediaItem = MediaItem.Builder().setUri(Uri.parse(uriValue)).setClippingConfiguration(
              MediaItem.ClippingConfiguration.Builder()
                .setStartPositionMs(segmentSourceStart)
                .setEndPositionMs(segmentSourceEnd)
                .build()
            ).build()
            val visualEffects = mutableListOf<androidx.media3.common.Effect>()
            val layerOverlays = mutableListOf<TextureOverlay>()
            val effect = clip["videoEffect"] as? Map<*, *>
            val effectId = effect?.get("id") as? String
            val clipIntensity = ((effect?.get("intensity") as? Number)?.toFloat() ?: 100f).coerceIn(0f,100f)/100f
            when (effectId) {
              "grayscale" -> visualEffects.add(HslAdjustment.Builder().adjustSaturation(-100f*clipIntensity).build())
              "sepia" -> visualEffects.add(HslAdjustment.Builder().adjustSaturation(-35f*clipIntensity).adjustHue(28f*clipIntensity).adjustLightness(4f*clipIntensity).build())
              "invert" -> visualEffects.add(RgbFilter.createInvertedFilter())
              "brightness" -> visualEffects.add(Brightness(0.65f*clipIntensity))
              "contrast" -> visualEffects.add(Contrast(0.65f*clipIntensity))
              "saturation" -> visualEffects.add(HslAdjustment.Builder().adjustSaturation(65f*clipIntensity).build())
              "warm" -> visualEffects.add(HslAdjustment.Builder().adjustHue(14f*clipIntensity).adjustLightness(3f*clipIntensity).build())
              "cool" -> visualEffects.add(HslAdjustment.Builder().adjustHue(-14f*clipIntensity).adjustLightness(-2f*clipIntensity).build())
            }
            val adjustments = clip["colorAdjustments"] as? Map<*, *> ?: emptyMap<Any, Any>()
            val brightness = ((adjustments["brightness"] as? Number)?.toFloat() ?: 0f).coerceIn(-100f,100f)
            val contrast = ((adjustments["contrast"] as? Number)?.toFloat() ?: 0f).coerceIn(-100f,100f)
            val saturation = ((adjustments["saturation"] as? Number)?.toFloat() ?: 0f).coerceIn(-100f,100f)
            val temperature = ((adjustments["temperature"] as? Number)?.toFloat() ?: 0f).coerceIn(-100f,100f)
            val tint = ((adjustments["tint"] as? Number)?.toFloat() ?: 0f).coerceIn(-100f,100f)
            if (brightness != 0f) visualEffects.add(Brightness(brightness/100f))
            if (contrast != 0f) visualEffects.add(Contrast(contrast/100f))
            if (saturation != 0f || temperature != 0f || tint != 0f) visualEffects.add(HslAdjustment.Builder().adjustSaturation(saturation).adjustHue((temperature*0.35f)+(tint*0.15f)).build())
            activeLayers.forEach { layer ->
              val tool = layer["toolId"] as? String ?: ""
              val amount = (((layer["intensity"] as? Number)?.toFloat() ?: 100f).coerceIn(0f,100f))/100f
              when (tool) {
                "brightness","exposure" -> visualEffects.add(Brightness(0.65f*amount))
                "contrast" -> visualEffects.add(Contrast(0.65f*amount))
                "saturation" -> visualEffects.add(HslAdjustment.Builder().adjustSaturation(65f*amount).build())
                "temperature","warm" -> visualEffects.add(HslAdjustment.Builder().adjustHue(18f*amount).adjustLightness(3f*amount).build())
                "tint" -> visualEffects.add(HslAdjustment.Builder().adjustHue(14f*amount).build())
                "hue" -> visualEffects.add(HslAdjustment.Builder().adjustHue(90f*amount).build())
                "vibrance","vivid" -> visualEffects.add(HslAdjustment.Builder().adjustSaturation(45f*amount).build())
                "highlights" -> { visualEffects.add(Brightness(0.22f*amount)); visualEffects.add(Contrast(0.12f*amount)) }
                "shadows" -> { visualEffects.add(Brightness(0.18f*amount)); visualEffects.add(Contrast(-0.12f*amount)) }
                "sharpness" -> visualEffects.add(GaussianBlurWithFrameOverlaid(0.8f+1.8f*amount,1.15f,1.15f))
                "glow" -> visualEffects.add(GaussianBlurWithFrameOverlaid(1f+3f*amount,1.2f,1.2f))
                "lensFlare","vignette","grain","glitch" -> createVisualLayerOverlay(tool,amount)?.let { layerOverlays.add(it) }
                "blur" -> visualEffects.add(GaussianBlur(0.5f+8f*amount))
                "mono" -> visualEffects.add(HslAdjustment.Builder().adjustSaturation(-100f*amount).build())
                "cinema" -> { visualEffects.add(Contrast(0.18f*amount)); visualEffects.add(HslAdjustment.Builder().adjustSaturation(-12f*amount).adjustHue(5f*amount).build()) }
                "fade" -> { visualEffects.add(Contrast(-0.2f*amount)); visualEffects.add(Brightness(0.08f*amount)) }
                else -> throw IllegalArgumentException("Unsupported visual layer: '${tool}'.")
              }
            }
            if (layerOverlays.isNotEmpty()) visualEffects.add(OverlayEffect(layerOverlays))
            val animation = clip["videoAnimation"] as? Map<*, *>
            val animationId = animation?.get("id") as? String
            val animationDurationUs = (((animation?.get("durationMs") as? Number)?.toLong() ?: 1000L).coerceAtLeast(200L))*1000L
            if (animationId != null) visualEffects.add(MatrixTransformation { timeUs ->
              val progress = (timeUs.toFloat()/animationDurationUs.toFloat()).coerceIn(0f,1f)
              val matrix = Matrix()
              when (animationId) {
                "zoomIn" -> { val scale=1f+0.22f*(1f-progress); matrix.setScale(scale,scale) }
                "zoomOut" -> { val scale=1f+0.22f*progress; matrix.setScale(scale,scale) }
                "slideLeft" -> matrix.setTranslate(-180f*(1f-progress),0f)
                "slideRight" -> matrix.setTranslate(180f*(1f-progress),0f)
                "rotate" -> matrix.setRotate(12f*(1f-progress))
                "fadeIn" -> { val scale=0.82f+0.18f*progress; matrix.setScale(scale,scale) }
                "fadeOut" -> { val scale=1f-0.12f*progress; matrix.setScale(scale,scale) }
                "pulse" -> { val scale=1f+0.08f*kotlin.math.sin(progress*6.28318f); matrix.setScale(scale,scale) }
                "bounce" -> matrix.setTranslate(0f,-90f*kotlin.math.abs(kotlin.math.sin(progress*6.28318f))*(1f-progress))
                "shake" -> matrix.setTranslate(16f*kotlin.math.sin(progress*50f)*(1f-progress),0f)
              }
              matrix
            })
            val editedBuilder = EditedMediaItem.Builder(mediaItem)
            if (speed != 1f) editedBuilder.setSpeed(object : SpeedProvider {
              override fun getSpeed(timeUs: Long): Float = speed
              override fun getNextSpeedChangeTimeUs(timeUs: Long): Long = C.TIME_UNSET
            })
            if (visualEffects.isNotEmpty()) editedBuilder.setEffects(Effects(emptyList(),visualEffects))
            editedBuilder.build()
          }
        }
      } catch (error: Exception) {
        promise.reject("E_INVALID_CLIP",error.message ?: "Video clip ya visual layer data durust nahi.",error)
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