package com.rezamanagement.rms

import android.app.Application
import androidx.work.*
import com.rezamanagement.rms.data.local.RmsDatabase
import com.rezamanagement.rms.data.local.TokenPreferences
import com.rezamanagement.rms.data.remote.RetrofitClient
import com.rezamanagement.rms.data.repository.RmsRepository
import com.rezamanagement.rms.worker.RmsSyncWorker
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.util.concurrent.TimeUnit

class RmsApplication : Application() {
    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    lateinit var prefs: TokenPreferences
        private set
    lateinit var database: RmsDatabase
        private set
    lateinit var repository: RmsRepository
        private set

    override fun onCreate() {
        super.onCreate()
        prefs = TokenPreferences(this)
        database = RmsDatabase.getInstance(this)
        val retrofitClient = RetrofitClient(
            tokenProvider = { prefs.cachedToken },
            onUnauthorized = {
                appScope.launch { prefs.clearToken() }
            }
        )
        repository = RmsRepository(prefs, database, retrofitClient)

        scheduleBackgroundSync()
    }

    private fun scheduleBackgroundSync() {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val request = PeriodicWorkRequestBuilder<RmsSyncWorker>(15, TimeUnit.MINUTES)
            .setConstraints(constraints)
            .build()
        WorkManager.getInstance(this).enqueueUniquePeriodicWork(
            "rms_periodic_sync",
            ExistingPeriodicWorkPolicy.KEEP,
            request
        )
    }
}
