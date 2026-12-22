package expo.modules.backgroundupload

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.ForegroundInfo
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.Constraints
import androidx.work.BackoffPolicy
import androidx.work.workDataOf
import androidx.work.ListenableWorker
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.io.BufferedReader
import java.io.DataOutputStream
import java.io.File
import java.io.InputStream
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.UUID
import java.util.concurrent.TimeUnit

private const val PREFS = "gen_live_background_uploads"
private const val KEY_JOB_ID = "jobId"
private const val CHANNEL_ID = "gen-live-background-uploads"
private const val NOTIFICATION_ID = 7314

class BackgroundUploadModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BackgroundUpload")

    AsyncFunction("enqueueUpload") { request: Map<String, Any?> ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android context available nahi hai.")
      val jobId = UUID.randomUUID().toString()
      val payload = JSONObject(request)
      payload.put("jobId", jobId)
      payload.put("status", "queued")
      payload.put("progress", 0)
      payload.put("cloudinaryUrl", "")
      payload.put("postId", "")
      payload.put("error", "")
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        .edit().putString(jobId, payload.toString()).commit()

      val constraints = Constraints.Builder()
        .setRequiredNetworkType(NetworkType.CONNECTED)
        .build()
      val work = OneTimeWorkRequestBuilder<BackgroundVideoUploadWorker>()
        .setInputData(workDataOf(KEY_JOB_ID to jobId))
        .setConstraints(constraints)
        .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
        .addTag("gen-live-video-upload")
        .build()
      WorkManager.getInstance(context).enqueueUniqueWork(
        "gen-live-upload-$jobId",
        ExistingWorkPolicy.KEEP,
        work
      )
      jobId
    }

    AsyncFunction("getUploadStatus") { jobId: String ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android context available nahi hai.")
      val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(jobId, null)
        ?: return@AsyncFunction null
      JSONObject(raw).toMap()
    }

    AsyncFunction("retryUpload") { jobId: String, authToken: String ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android context available nahi hai.")
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val raw = prefs.getString(jobId, null) ?: throw IllegalStateException("Pending upload record nahi mila.")
      val item = JSONObject(raw)
      item.put("authToken", authToken)
      item.put("status", "queued")
      item.put("error", "")
      item.put("stage", "Upload dobara queue ho rahi hai...")
      if (item.optString("cloudinaryUrl").isNotBlank()) item.put("progress", 95) else item.put("progress", 0)
      prefs.edit().putString(jobId, item.toString()).commit()
      val constraints = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
      val work = OneTimeWorkRequestBuilder<BackgroundVideoUploadWorker>()
        .setInputData(workDataOf(KEY_JOB_ID to jobId))
        .setConstraints(constraints)
        .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
        .addTag("gen-live-video-upload")
        .build()
      WorkManager.getInstance(context).enqueueUniqueWork("gen-live-upload-$jobId", ExistingWorkPolicy.REPLACE, work)
      true
    }

    AsyncFunction("cancelUpload") { jobId: String ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android context available nahi hai.")
      WorkManager.getInstance(context).cancelUniqueWork("gen-live-upload-$jobId")
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val raw = prefs.getString(jobId, null) ?: return@AsyncFunction false
      val item = JSONObject(raw).put("status", "cancelled").put("error", "Upload user ne cancel kar di.")
      prefs.edit().putString(jobId, item.toString()).commit()
      true
    }
  }
}

private fun JSONObject.toMap(): Map<String, Any?> {
  val result = mutableMapOf<String, Any?>()
  val keys = keys()
  while (keys.hasNext()) {
    val key = keys.next()
    val value = get(key)
    result[key] = if (value == JSONObject.NULL) null else value
  }
  return result
}

class BackgroundVideoUploadWorker(
  appContext: Context,
  params: WorkerParameters
) : CoroutineWorker(appContext, params) {

  private fun readJob(): JSONObject? {
    val id = inputData.getString(KEY_JOB_ID) ?: return null
    val raw = applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(id, null)
      ?: return null
    return JSONObject(raw)
  }

  private fun saveJob(job: JSONObject) {
    val id = job.optString("jobId")
    applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .edit().putString(id, job.toString()).commit()
  }

  private fun notifyProgress(job: JSONObject, progress: Int, message: String) {
    val notification = buildNotification(progress, message, false)
    val manager = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    manager.notify(NOTIFICATION_ID, notification)
    job.put("progress", progress)
    job.put("stage", message)
    saveJob(job)
    setProgressAsync(workDataOf("progress" to progress, "stage" to message))
  }

  private fun buildNotification(progress: Int, message: String, complete: Boolean): Notification {
    ensureChannel()
    val builder = NotificationCompat.Builder(applicationContext, CHANNEL_ID)
      .setSmallIcon(applicationContext.applicationInfo.icon)
      .setContentTitle(if (complete) "Gen Video Live: Upload complete" else "Gen Video Live: Uploading")
      .setContentText(message)
      .setOnlyAlertOnce(true)
      .setOngoing(!complete)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setProgress(100, progress.coerceIn(0, 100), false)
    return builder.build()
  }

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (manager.getNotificationChannel(CHANNEL_ID) == null) {
        manager.createNotificationChannel(
          NotificationChannel(CHANNEL_ID, "Video uploads", NotificationManager.IMPORTANCE_LOW)
        )
      }
    }
  }

  private fun foregroundInfo(progress: Int, message: String): ForegroundInfo {
    val notification = buildNotification(progress, message, false)
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      ForegroundInfo(
        NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
      )
    } else {
      ForegroundInfo(NOTIFICATION_ID, notification)
    }
  }

  private fun readUri(uri: Uri): InputStream {
    return when (uri.scheme) {
      "content" -> applicationContext.contentResolver.openInputStream(uri)
        ?: throw IllegalStateException("Selected video file open nahi ho saki.")
      "file", null -> File(uri.path ?: throw IllegalStateException("Video file path missing hai.")).inputStream()
      else -> throw IllegalArgumentException("Unsupported local video URI.")
    }
  }

  private fun uploadCloudinary(job: JSONObject): JSONObject {
    val fileUri = Uri.parse(job.getString("fileUri"))
    val cloudName = job.getString("cloudName")
    val uploadPreset = job.getString("uploadPreset")
    val connection = (URL("https://api.cloudinary.com/v1_1/$cloudName/video/upload").openConnection() as HttpURLConnection)
    val boundary = "----GenLiveUpload" + UUID.randomUUID().toString().replace("-", "")
    connection.requestMethod = "POST"
    connection.doOutput = true
    connection.connectTimeout = 30000
    connection.readTimeout = 120000
    connection.setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
    connection.setChunkedStreamingMode(64 * 1024)
    val fileName = job.optString("fileName").ifBlank { "gen-live-video.mp4" }
    val output = DataOutputStream(connection.outputStream)
    output.writeBytes("--$boundary\r\n")
    output.writeBytes("Content-Disposition: form-data; name=\"upload_preset\"\r\n\r\n")
    output.writeBytes("$uploadPreset\r\n")
    output.writeBytes("--$boundary\r\n")
    output.writeBytes("Content-Disposition: form-data; name=\"file\"; filename=\"$fileName\"\r\n")
    output.writeBytes("Content-Type: video/mp4\r\n\r\n")
    val input = readUri(fileUri)
    val buffer = ByteArray(64 * 1024)
    var total = 0L
    var lastReportedPercent = 0
    val fileLength = if (fileUri.scheme == "content") {
      applicationContext.contentResolver.openAssetFileDescriptor(fileUri, "r")?.use { it.length } ?: -1L
    } else {
      File(fileUri.path ?: "").length()
    }
    input.use { stream ->
      while (true) {
        val count = stream.read(buffer)
        if (count < 0) break
        output.write(buffer, 0, count)
        total += count
        if (fileLength > 0) {
          val percent = (total.toDouble() / fileLength.toDouble() * 90.0).toInt().coerceIn(1, 90)
          if (percent > lastReportedPercent) {
            lastReportedPercent = percent
            notifyProgress(job, percent, "Video Cloudinary par upload ho rahi hai: $percent%")
          }
        }
      }
    }
    output.writeBytes("\r\n--$boundary--\r\n")
    output.flush()
    output.close()
    val code = connection.responseCode
    val responseStream = if (code in 200..299) connection.inputStream else connection.errorStream
    val responseText = responseStream?.bufferedReader()?.use { it.readText() } ?: ""
    connection.disconnect()
    if (code !in 200..299) {
      if (code == 429 || code >= 500) throw java.io.IOException("Cloudinary temporary error ($code).")
      throw IllegalStateException("Cloudinary upload fail hui: $responseText")
    }
    val response = JSONObject(responseText)
    if (response.optString("secure_url").isBlank()) {
      throw IllegalStateException("Cloudinary ne video URL return nahi ki.")
    }
    return response
  }

  private fun savePost(job: JSONObject, cloud: JSONObject): String {
    val metadata = JSONObject(job.getString("postData"))
    metadata.put("videoUrl", cloud.optString("secure_url"))
    metadata.put("originalAudioUrl", cloud.optString("secure_url").replace("/video/upload/", "/video/upload/f_mp3/").replace(Regex("\\.(mp4|mov|webm|mkv|avi|m4v)$", RegexOption.IGNORE_CASE), ".mp3"))
    metadata.put("cloudinaryPublicId", cloud.optString("public_id"))
    metadata.put("resourceType", cloud.optString("resource_type", "video"))
    metadata.put("format", cloud.optString("format"))
    metadata.put("duration", if (cloud.has("duration")) cloud.optDouble("duration") else JSONObject.NULL)
    val id = job.getString("jobId")
    val base = job.getString("databaseUrl").trimEnd('/')
    val token = URLEncoder.encode(job.getString("authToken"), "UTF-8")
    val url = URL("$base/posts/$id.json?auth=$token")
    val connection = url.openConnection() as HttpURLConnection
    connection.requestMethod = "PUT"
    connection.doOutput = true
    connection.connectTimeout = 30000
    connection.readTimeout = 60000
    connection.setRequestProperty("Content-Type", "application/json")
    connection.outputStream.use { it.write(metadata.toString().toByteArray(Charsets.UTF_8)) }
    val code = connection.responseCode
    val body = (if (code in 200..299) connection.inputStream else connection.errorStream)
      ?.bufferedReader()?.use(BufferedReader::readText) ?: ""
    connection.disconnect()
    if (code !in 200..299) {
      if (code == 401 || code == 403) throw IllegalStateException("Firebase login token expire ho gaya. Dobara login karke retry karein.")
      if (code == 429 || code >= 500) throw java.io.IOException("Firebase temporary error ($code).")
      throw IllegalStateException("Firebase post save nahi hui: $body")
    }
    return id
  }

  override suspend fun doWork(): ListenableWorker.Result {
    val job = readJob() ?: return ListenableWorker.Result.failure()
    try {
      setForeground(foregroundInfo(job.optInt("progress", 0), "Upload queue shuru ho rahi hai..."))
      job.put("status", "uploading")
      saveJob(job)

      var cloud = if (job.optString("cloudinaryUrl").isNotBlank()) {
        JSONObject().put("secure_url", job.optString("cloudinaryUrl"))
          .put("public_id", job.optString("cloudinaryPublicId"))
          .put("resource_type", "video")
          .put("format", job.optString("format"))
          .put("duration", job.optDouble("duration", 0.0))
      } else {
        notifyProgress(job, 0, "Video upload shuru ho rahi hai...")
        uploadCloudinary(job).also {
          job.put("cloudinaryUrl", it.optString("secure_url"))
          job.put("cloudinaryPublicId", it.optString("public_id"))
          job.put("format", it.optString("format"))
          job.put("duration", it.optDouble("duration", 0.0))
          saveJob(job)
        }
      }

      notifyProgress(job, 95, "Video upload ho gayi. Firebase par post save ho rahi hai...")
      val postId = if (job.optString("postId").isNotBlank()) job.optString("postId") else savePost(job, cloud)
      job.put("postId", postId)
      job.put("status", "completed")
      job.put("progress", 100)
      job.put("stage", "Uploaded Complete")
      job.put("error", "")
      saveJob(job)
      val manager = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      manager.notify(NOTIFICATION_ID, buildNotification(100, "Aapki video post publish ho gayi hai.", true))
      return ListenableWorker.Result.success(workDataOf("jobId" to job.optString("jobId"), "postId" to postId))
    } catch (error: java.io.IOException) {
      job.put("status", "retrying")
      job.put("error", error.message ?: "Network issue. Dobara koshish hogi.")
      saveJob(job)
      notifyProgress(job, job.optInt("progress", 0), "Internet issue. Upload dobara try ho rahi hai...")
      return ListenableWorker.Result.retry()
    } catch (error: Exception) {
      job.put("status", "failed")
      job.put("error", error.message ?: "Upload fail ho gayi.")
      saveJob(job)
      val manager = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      manager.notify(NOTIFICATION_ID, buildNotification(job.optInt("progress", 0), "Upload fail: " + job.optString("error"), true))
      return Result.failure(workDataOf("error" to job.optString("error")))
    }
  }
}
