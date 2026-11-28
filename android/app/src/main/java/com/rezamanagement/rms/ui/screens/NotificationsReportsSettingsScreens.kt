package com.rezamanagement.rms.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Logout
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rezamanagement.rms.ui.viewmodel.RmsUiState

@Composable
fun NotificationsScreen(
    state: RmsUiState,
    onMarkRead: (Int) -> Unit
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            Text("Notifications (${state.notifications.size})", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        }
        if (state.notifications.isEmpty()) {
            item { Text("You are all caught up.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
        } else {
            items(state.notifications) { n ->
                Card(
                    onClick = { if (n.isRead == 0) onMarkRead(n.id) },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(modifier = Modifier.padding(14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Icon(
                            Icons.Default.Notifications,
                            contentDescription = null,
                            tint = if (n.isRead == 0) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text(n.title, fontWeight = if (n.isRead == 0) FontWeight.Bold else FontWeight.Medium, fontSize = 14.sp)
                            Text(n.message, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text("${n.type} · ${n.createdAt}", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ReportsScreen(state: RmsUiState) {
    val t = state.dashboard.totals
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Text("Authorized Reports Summary", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        }
        if (!state.hasPermission("reports", "view")) {
            item {
                Text(
                    "Your role does not include Reports access. Contact your Super Admin for authorization.",
                    color = MaterialTheme.colorScheme.error
                )
            }
        } else {
            item {
                Card(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(state.branding.appName, fontWeight = FontWeight.Bold)
                        ReportLine("Employees in Scope", t.employees.toString())
                        ReportLine("Present Today", t.presentToday.toString())
                        ReportLine("Late Today", t.lateToday.toString())
                        ReportLine("Pending Leave Requests", t.pendingLeaves.toString())
                        ReportLine("Pending Applications", t.pendingApplications.toString())
                        ReportLine("Active Tasks", t.activeTasks.toString())
                        ReportLine("Total Qafilas", t.qafilaCount.toString())
                        ReportLine("Total Ijtimas", t.ijtimaCount.toString())
                        ReportLine("Monthly Payroll Net", "%.2f".format(t.monthlyPayrollNet))
                    }
                }
            }
        }
    }
}

@Composable
private fun ReportLine(label: String, value: String) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, fontSize = 14.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
fun SettingsScreen(
    state: RmsUiState,
    onLanguageChange: (String) -> Unit,
    onDarkModeChange: (Boolean) -> Unit,
    onSaveServerUrl: (String) -> Unit,
    onLogout: () -> Unit
) {
    var urlDraft by remember(state.serverUrl) { mutableStateOf(state.serverUrl) }
    var confirmLogout by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Text("RMS Settings", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        }

        item {
            Card(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Language (Multilingual + Urdu RTL)", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(selected = state.language == "en", onClick = { onLanguageChange("en") }, label = { Text("English") })
                        FilterChip(selected = state.language == "bn", onClick = { onLanguageChange("bn") }, label = { Text("বাংলা") })
                        FilterChip(selected = state.language == "ur", onClick = { onLanguageChange("ur") }, label = { Text("اردو") })
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("Dark Theme", fontSize = 14.sp)
                        Switch(checked = state.darkMode, onCheckedChange = onDarkModeChange)
                    }
                }
            }
        }

        item {
            Card(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Shared RMS Backend Server", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    OutlinedTextField(
                        value = urlDraft,
                        onValueChange = { urlDraft = it },
                        label = { Text("API Base URL") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Button(onClick = { onSaveServerUrl(urlDraft) }) { Text("Save Endpoint") }
                }
            }
        }

        item {
            Button(
                onClick = { confirmLogout = true },
                colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                modifier = Modifier.fillMaxWidth()
            ) {
                Icon(Icons.Default.Logout, contentDescription = null)
                Spacer(Modifier.width(8.dp))
                Text("Secure Logout & Clear Local Cache")
            }
        }
    }

    if (confirmLogout) {
        AlertDialog(
            onDismissRequest = { confirmLogout = false },
            title = { Text("Confirm Secure Logout") },
            text = { Text("This invalidates your active session token on the shared RMS backend and clears local offline cache.") },
            confirmButton = {
                Button(onClick = {
                    confirmLogout = false
                    onLogout()
                }) { Text("Sign Out") }
            },
            dismissButton = {
                TextButton(onClick = { confirmLogout = false }) { Text("Cancel") }
            }
        )
    }
}
