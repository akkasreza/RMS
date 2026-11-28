package com.rezamanagement.rms.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.rezamanagement.rms.data.model.*
import com.rezamanagement.rms.data.repository.RmsRepository
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch

data class RmsUiState(
    val initializing: Boolean = true,
    val loading: Boolean = false,
    val branding: BrandingDto = BrandingDto(),
    val needsSetup: Boolean = false,
    val requires2FA: Boolean = false,
    val user: AuthUserDto? = null,
    val linkedEmployee: LinkedEmployeeDto? = null,
    val activeSessions: Int = 1,
    val dashboard: DashboardSummaryDto = DashboardSummaryDto(),
    val employees: List<EmployeeDto> = emptyList(),
    val attendance: List<AttendanceRecordDto> = emptyList(),
    val leaveRequests: List<LeaveRequestDto> = emptyList(),
    val tasks: List<TaskItemDto> = emptyList(),
    val activityCategories: List<ActivityCategoryDto> = emptyList(),
    val activityLogs: List<ActivityLogDto> = emptyList(),
    val qafilas: List<QafilaDto> = emptyList(),
    val ijtimas: List<IjtimaDto> = emptyList(),
    val notifications: List<NotificationDto> = emptyList(),
    val serverUrl: String = "",
    val language: String = "en",
    val darkMode: Boolean = false,
    val bannerMessage: String? = null,
    val isBannerError: Boolean = false
) {
    fun hasPermission(module: String, action: String): Boolean {
        val u = user ?: return false
        if (u.roleSlug == "super_admin") return true
        return u.permissions[module]?.get(action) == true
    }
}

class RmsViewModel(private val repo: RmsRepository) : ViewModel() {
    private val _state = MutableStateFlow(RmsUiState())
    val state: StateFlow<RmsUiState> = _state.asStateFlow()

    init {
        viewModelScope.launch {
            repo.prefs.serverUrlFlow.collect { url ->
                _state.update { it.copy(serverUrl = url) }
            }
        }
        viewModelScope.launch {
            repo.prefs.languageFlow.collect { lang ->
                _state.update { it.copy(language = lang) }
            }
        }
        viewModelScope.launch {
            repo.prefs.darkModeFlow.collect { dark ->
                _state.update { it.copy(darkMode = dark) }
            }
        }
        bootstrapSession()
    }

    fun clearBanner() {
        _state.update { it.copy(bannerMessage = null, isBannerError = false) }
    }

    private fun showNotice(msg: String, isError: Boolean = false) {
        _state.update { it.copy(bannerMessage = msg, isBannerError = isError) }
    }

    fun bootstrapSession() {
        viewModelScope.launch {
            _state.update { it.copy(initializing = true) }
            try {
                val branding = runCatching { repo.getBranding() }.getOrDefault(BrandingDto())
                val status = runCatching { repo.getAuthStatus() }.getOrDefault(AuthStatusDto())
                val token = repo.prefs.loadInitialToken()
                if (!token.isNullOrBlank()) {
                    val me = runCatching { repo.getMe() }.getOrNull()
                    if (me != null) {
                        _state.update {
                            it.copy(
                                initializing = false,
                                branding = branding,
                                needsSetup = status.needsSetup,
                                user = me.user,
                                linkedEmployee = me.employee,
                                activeSessions = me.activeSessions
                            )
                        }
                        refreshAllAuthorizedData()
                        return@launch
                    } else {
                        repo.prefs.clearToken()
                    }
                }
                _state.update {
                    it.copy(
                        initializing = false,
                        branding = branding,
                        needsSetup = status.needsSetup,
                        user = null
                    )
                }
            } catch (e: Exception) {
                _state.update {
                    it.copy(
                        initializing = false,
                        bannerMessage = "Server unreachable. Check Server API URL in Settings.",
                        isBannerError = true
                    )
                }
            }
        }
    }

    fun saveServerUrl(url: String) {
        viewModelScope.launch {
            repo.prefs.saveServerUrl(url)
            showNotice("Shared RMS Backend URL updated.")
            bootstrapSession()
        }
    }

    fun setLanguage(lang: String) {
        viewModelScope.launch { repo.prefs.saveLanguage(lang) }
    }

    fun setDarkMode(enabled: Boolean) {
        viewModelScope.launch { repo.prefs.saveDarkMode(enabled) }
    }

    fun bootstrapSuperAdmin(fullName: String, email: String, password: String, orgName: String) {
        viewModelScope.launch {
            _state.update { it.copy(loading = true) }
            val result = repo.bootstrapSuperAdmin(BootstrapRequest(fullName, email, password, orgName))
            result.onSuccess { msg ->
                showNotice(msg)
                bootstrapSession()
            }.onFailure { err ->
                showNotice(err.message ?: "Super Admin setup failed.", true)
            }
            _state.update { it.copy(loading = false) }
        }
    }

    fun login(email: String, password: String, totpCode: String?) {
        viewModelScope.launch {
            _state.update { it.copy(loading = true) }
            val result = repo.login(email, password, totpCode)
            result.onSuccess { res ->
                if (res.requires2FA == true) {
                    _state.update { it.copy(requires2FA = true, loading = false) }
                    showNotice("Enter your 6-digit Two-Factor Authentication code.")
                } else {
                    _state.update { it.copy(requires2FA = false) }
                    bootstrapSession()
                }
            }.onFailure { err ->
                showNotice(err.message ?: "Login failed.", true)
                _state.update { it.copy(loading = false) }
            }
        }
    }

    fun logout() {
        viewModelScope.launch {
            repo.logout()
            _state.update {
                it.copy(
                    user = null,
                    linkedEmployee = null,
                    dashboard = DashboardSummaryDto(),
                    employees = emptyList(),
                    attendance = emptyList(),
                    leaveRequests = emptyList(),
                    tasks = emptyList(),
                    activityLogs = emptyList(),
                    qafilas = emptyList(),
                    ijtimas = emptyList(),
                    notifications = emptyList(),
                    requires2FA = false
                )
            }
            showNotice("Signed out securely and cleared local cache.")
        }
    }

    fun refreshAllAuthorizedData() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true) }
            runCatching { repo.syncPendingAttendance() }
            val current = _state.value
            val summary = runCatching { repo.getDashboardSummary() }.getOrDefault(current.dashboard)
            val emps = if (current.hasPermission("employees", "view")) runCatching { repo.getEmployees() }.getOrDefault(emptyList()) else emptyList()
            val att = if (current.hasPermission("attendance", "view")) runCatching { repo.getAttendance() }.getOrDefault(emptyList()) else emptyList()
            val leaves = if (current.hasPermission("leave", "view")) runCatching { repo.getLeaveRequests() }.getOrDefault(emptyList()) else emptyList()
            val tasks = if (current.hasPermission("tasks", "view")) runCatching { repo.getTasks() }.getOrDefault(emptyList()) else emptyList()
            val cats = if (current.hasPermission("activities", "view")) runCatching { repo.getActivityCategories() }.getOrDefault(emptyList()) else emptyList()
            val logs = if (current.hasPermission("activities", "view")) runCatching { repo.getActivityLogs() }.getOrDefault(emptyList()) else emptyList()
            val qafilas = if (current.hasPermission("qafila", "view")) runCatching { repo.getQafilas() }.getOrDefault(emptyList()) else emptyList()
            val ijtimas = if (current.hasPermission("ijtima", "view")) runCatching { repo.getIjtimas() }.getOrDefault(emptyList()) else emptyList()
            val notifs = runCatching { repo.getNotifications() }.getOrDefault(emptyList())

            _state.update {
                it.copy(
                    loading = false,
                    dashboard = summary,
                    employees = emps,
                    attendance = att,
                    leaveRequests = leaves,
                    tasks = tasks,
                    activityCategories = cats,
                    activityLogs = logs,
                    qafilas = qafilas,
                    ijtimas = ijtimas,
                    notifications = notifs
                )
            }
        }
    }

    fun submitAttendance(req: AttendanceSubmitRequest) {
        viewModelScope.launch {
            val res = repo.submitAttendance(req)
            res.onSuccess {
                showNotice(it)
                refreshAllAuthorizedData()
            }.onFailure { showNotice(it.message ?: "Attendance submission failed.", true) }
        }
    }

    fun submitLeave(req: LeaveCreateRequest) {
        viewModelScope.launch {
            val res = repo.createLeaveRequest(req)
            res.onSuccess {
                showNotice(it)
                refreshAllAuthorizedData()
            }.onFailure { showNotice(it.message ?: "Leave request failed.", true) }
        }
    }

    fun reviewLeave(id: Int, decision: String, comment: String) {
        viewModelScope.launch {
            val res = repo.reviewLeaveRequest(id, decision, comment)
            res.onSuccess {
                showNotice(it)
                refreshAllAuthorizedData()
            }.onFailure { showNotice(it.message ?: "Review failed.", true) }
        }
    }

    fun updateTaskStatus(id: Int, status: String, progress: Int) {
        viewModelScope.launch {
            val res = repo.updateTask(id, status, progress)
            res.onSuccess {
                showNotice(it)
                refreshAllAuthorizedData()
            }.onFailure { showNotice(it.message ?: "Task update failed.", true) }
        }
    }

    fun submitActivityLog(req: ActivityLogCreateRequest) {
        viewModelScope.launch {
            val res = repo.createActivityLog(req)
            res.onSuccess {
                showNotice(it)
                refreshAllAuthorizedData()
            }.onFailure { showNotice(it.message ?: "Activity log failed.", true) }
        }
    }

    fun submitQafila(req: QafilaCreateRequest) {
        viewModelScope.launch {
            val res = repo.createQafila(req)
            res.onSuccess {
                showNotice(it)
                refreshAllAuthorizedData()
            }.onFailure { showNotice(it.message ?: "Qafila creation failed.", true) }
        }
    }

    fun submitIjtima(req: IjtimaCreateRequest) {
        viewModelScope.launch {
            val res = repo.createIjtima(req)
            res.onSuccess {
                showNotice(it)
                refreshAllAuthorizedData()
            }.onFailure { showNotice(it.message ?: "Ijtima creation failed.", true) }
        }
    }

    fun markNotificationRead(id: Int) {
        viewModelScope.launch {
            repo.markNotificationRead(id)
            refreshAllAuthorizedData()
        }
    }
}

class RmsViewModelFactory(private val repo: RmsRepository) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T {
        return RmsViewModel(repo) as T
    }
}
