package com.rezamanagement.rms.worker

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.rezamanagement.rms.RmsApplication

class RmsSyncWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val app = applicationContext as? RmsApplication ?: return Result.success()
        val repo = app.repository
        if (repo.prefs.loadInitialToken().isNullOrBlank()) {
            return Result.success()
        }
        return try {
            repo.syncPendingAttendance()
            repo.getNotifications()
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }
}
