# Gen Video Live Android background upload

This local Expo module uses Android WorkManager with a foreground notification. WorkManager persists the job across app process death and device reboot, subject to Android force-stop and battery/network policies.

The worker streams one already-prepared video file to Cloudinary, then writes the supplied post metadata to Firebase Realtime Database using a deterministic post key. It persists the Cloudinary URL before the Firebase write so WorkManager retries do not upload the same video again when only the database step failed.

The React Native app must retain the source file until the job reaches a terminal state. The caller should poll `getUploadStatus(jobId)` while active and restore active job IDs from app storage after relaunch.
