package com.rezamanagement.rms

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.rezamanagement.rms.ui.screens.*
import com.rezamanagement.rms.ui.theme.RmsTheme
import com.rezamanagement.rms.ui.viewmodel.RmsViewModel
import com.rezamanagement.rms.ui.viewmodel.RmsViewModelFactory

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = application as RmsApplication

        setContent {
            val vm: RmsViewModel = viewModel(factory = RmsViewModelFactory(app.repository))
            val state by vm.state.collectAsState()
            val layoutDirection = if (state.language == "ur") LayoutDirection.Rtl else LayoutDirection.Ltr

            CompositionLocalProvider(LocalLayoutDirection provides layoutDirection) {
                RmsTheme(darkTheme = state.darkMode) {
                    val snackbarHostState = remember { SnackbarHostState() }

                    LaunchedEffect(state.bannerMessage) {
                        val msg = state.bannerMessage
                        if (!msg.isNullOrBlank()) {
                            snackbarHostState.showSnackbar(msg)
                            vm.clearBanner()
                        }
                    }

                    when {
                        state.initializing -> SplashScreen(state.branding.appName)
                        state.user == null -> Scaffold(snackbarHost = { SnackbarHost(snackbarHostState) }) { pad ->
                            Box(modifier = Modifier.padding(pad)) {
                                AuthScreen(
                                    state = state,
                                    onLogin = vm::login,
                                    onBootstrap = vm::bootstrapSuperAdmin,
                                    onSaveServerUrl = vm::saveServerUrl
                                )
                            }
                        }

                        else -> {
                            val navController = rememberNavController()
                            val navBackStackEntry by navController.currentBackStackEntryAsState()
                            val currentRoute = navBackStackEntry?.destination?.route ?: "dashboard"

                            Scaffold(
                                snackbarHost = { SnackbarHost(snackbarHostState) },
                                topBar = {
                                    @OptIn(ExperimentalMaterial3Api::class)
                                    TopAppBar(
                                        title = { Text(state.branding.shortName + " · " + state.branding.organizationName) },
                                        actions = {
                                            IconButton(onClick = { navController.navigate("notifications") }) {
                                                Icon(Icons.Default.Notifications, contentDescription = "Notifications")
                                            }
                                            IconButton(onClick = { navController.navigate("settings") }) {
                                                Icon(Icons.Default.Settings, contentDescription = "Settings")
                                            }
                                        }
                                    )
                                },
                                bottomBar = {
                                    NavigationBar {
                                        val items = listOf(
                                            Triple("dashboard", "Home", Icons.Default.Dashboard),
                                            Triple("attendance", "Attendance", Icons.Default.LocationOn),
                                            Triple("leave", "Leave", Icons.Default.EventNote),
                                            Triple("operations", "Ops", Icons.Default.Workspaces),
                                            Triple("profile", "Profile", Icons.Default.Person)
                                        )
                                        items.forEach { (route, label, icon) ->
                                            NavigationBarItem(
                                                selected = currentRoute == route,
                                                onClick = {
                                                    navController.navigate(route) {
                                                        launchSingleTop = true
                                                        restoreState = true
                                                    }
                                                },
                                                icon = { Icon(icon, contentDescription = label) },
                                                label = { Text(label) }
                                            )
                                        }
                                    }
                                }
                            ) { pad ->
                                NavHost(
                                    navController = navController,
                                    startDestination = "dashboard",
                                    modifier = Modifier.padding(pad)
                                ) {
                                    composable("dashboard") {
                                        DashboardScreen(
                                            state = state,
                                            onRefresh = vm::refreshAllAuthorizedData,
                                            onNavigate = { navController.navigate(it) }
                                        )
                                    }
                                    composable("attendance") {
                                        AttendanceScreen(state = state, onSubmitAttendance = vm::submitAttendance)
                                    }
                                    composable("leave") {
                                        LeaveScreen(
                                            state = state,
                                            onCreateLeave = vm::submitLeave,
                                            onReviewLeave = vm::reviewLeave
                                        )
                                    }
                                    composable("operations") {
                                        OperationsScreen(
                                            state = state,
                                            onUpdateTask = vm::updateTaskStatus,
                                            onLogActivity = vm::submitActivityLog,
                                            onCreateQafila = vm::submitQafila,
                                            onCreateIjtima = vm::submitIjtima
                                        )
                                    }
                                    composable("profile") {
                                        ProfileScreen(state = state)
                                    }
                                    composable("notifications") {
                                        NotificationsScreen(state = state, onMarkRead = vm::markNotificationRead)
                                    }
                                    composable("reports") {
                                        ReportsScreen(state = state)
                                    }
                                    composable("settings") {
                                        SettingsScreen(
                                            state = state,
                                            onLanguageChange = vm::setLanguage,
                                            onDarkModeChange = vm::setDarkMode,
                                            onSaveServerUrl = vm::saveServerUrl,
                                            onLogout = vm::logout
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
