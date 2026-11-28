package com.rezamanagement.rms.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rezamanagement.rms.ui.theme.RmsEmerald
import com.rezamanagement.rms.ui.theme.RmsGold
import com.rezamanagement.rms.ui.theme.RmsNavy
import com.rezamanagement.rms.ui.viewmodel.RmsUiState

@Composable
fun DashboardScreen(
    state: RmsUiState,
    onRefresh: () -> Unit,
    onNavigate: (String) -> Unit
) {
    val totals = state.dashboard.totals
    val user = state.user

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Card(
                colors = CardDefaults.cardColors(containerColor = RmsEmerald),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(18.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            text = state.branding.organizationName,
                            color = RmsGold,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = user?.fullName ?: "RMS User",
                            color = MaterialTheme.colorScheme.onPrimary,
                            fontSize = 20.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "${user?.roleName ?: ""} · Scope: ${user?.scopeLevel ?: "self"}",
                            color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.85f),
                            fontSize = 12.sp
                        )
                    }
                    IconButton(onClick = onRefresh) {
                        Icon(Icons.Default.Refresh, contentDescription = "Refresh", tint = MaterialTheme.colorScheme.onPrimary)
                    }
                }
            }
        }

        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                KpiCard("Employees", totals.employees.toString(), Icons.Default.People, Modifier.weight(1f))
                KpiCard("Present Today", totals.presentToday.toString(), Icons.Default.CheckCircle, Modifier.weight(1f))
            }
        }

        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                KpiCard("Pending Leaves", totals.pendingLeaves.toString(), Icons.Default.EventNote, Modifier.weight(1f))
                KpiCard("Active Tasks", totals.activeTasks.toString(), Icons.Default.TaskAlt, Modifier.weight(1f))
            }
        }

        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                KpiCard("Qafilas", totals.qafilaCount.toString(), Icons.Default.Explore, Modifier.weight(1f))
                KpiCard("Ijtimas", totals.ijtimaCount.toString(), Icons.Default.Groups, Modifier.weight(1f))
            }
        }

        item {
            Text("Quick Modules", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        }

        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                QuickNavRow("GPS & Manual Attendance", "Check-in with live GPS or reason", Icons.Default.LocationOn) { onNavigate("attendance") }
                QuickNavRow("Leave & Approvals", "Submit leave or review pending requests", Icons.Default.EventAvailable) { onNavigate("leave") }
                QuickNavRow("Tasks, Activities, Qafila & Ijtima", "Operational field & organizational tracking", Icons.Default.Workspaces) { onNavigate("operations") }
                if (state.hasPermission("reports", "view")) {
                    QuickNavRow("Authorized Reports & Analytics", "Live metrics scoped to your authority", Icons.Default.Assessment) { onNavigate("reports") }
                }
                QuickNavRow("Employee Profile & Role", "Personal RMS profile & RBAC permissions", Icons.Default.Badge) { onNavigate("profile") }
            }
        }
    }
}

@Composable
private fun KpiCard(label: String, value: String, icon: ImageVector, modifier: Modifier) {
    Card(modifier = modifier, shape = RoundedCornerShape(14.dp)) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Icon(icon, contentDescription = null, tint = RmsEmerald, modifier = Modifier.size(20.dp))
            Text(value, fontSize = 22.sp, fontWeight = FontWeight.Bold)
            Text(label, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun QuickNavRow(title: String, subtitle: String, icon: ImageVector, onClick: () -> Unit) {
    Card(onClick = onClick, shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Icon(icon, contentDescription = null, tint = RmsNavy)
            Column(modifier = Modifier.weight(1f)) {
                Text(title, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                Text(subtitle, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Icon(Icons.Default.ChevronRight, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
fun ProfileScreen(state: RmsUiState) {
    val user = state.user
    val emp = state.linkedEmployee

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Text("Employee Profile & Authority", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        }
        item {
            Card(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    ProfileRow("Full Name", user?.fullName ?: "—")
                    ProfileRow("Email", user?.email ?: "—")
                    ProfileRow("Assigned Role", user?.roleName ?: "—")
                    ProfileRow("Hierarchy Scope", user?.scopeLevel ?: "self")
                    ProfileRow("2FA Protection", if (user?.totpEnabled == true) "Enabled" else "Optional (Enable on Web)")
                    ProfileRow("Active Sessions", state.activeSessions.toString())
                }
            }
        }
        item {
            Card(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(state.branding.hrDepartmentName, fontWeight = FontWeight.Bold, color = RmsEmerald)
                    if (emp != null) {
                        ProfileRow("RMS Employee ID", emp.employeeCode)
                        ProfileRow("Employee Name", emp.fullName)
                        ProfileRow("Designation", emp.designation ?: "—")
                    } else {
                        Text(
                            "No linked employee profile yet. Link your user account to an employee record via Admin Control Panel.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ProfileRow(label: String, value: String) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    }
}
