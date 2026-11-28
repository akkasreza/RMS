package com.rezamanagement.rms.ui.screens

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.MyLocation
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.google.android.gms.location.LocationServices
import com.rezamanagement.rms.data.model.AttendanceSubmitRequest
import com.rezamanagement.rms.data.model.LeaveCreateRequest
import com.rezamanagement.rms.ui.theme.RmsEmerald
import com.rezamanagement.rms.ui.viewmodel.RmsUiState
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter

@SuppressLint("MissingPermission")
@Composable
fun AttendanceScreen(
    state: RmsUiState,
    onSubmitAttendance: (AttendanceSubmitRequest) -> Unit
) {
    val context = LocalContext.current
    val defaultEmpId = state.linkedEmployee?.id ?: state.employees.firstOrNull()?.id ?: 0
    var selectedEmployeeId by remember(defaultEmpId) { mutableIntStateOf(defaultEmpId) }
    var method by remember { mutableStateOf("GPS") }
    var gpsLat by remember { mutableStateOf<Double?>(null) }
    var gpsLng by remember { mutableStateOf<Double?>(null) }
    var gpsStatus by remember { mutableStateOf("Tap 'Capture GPS' or switch to Manual check-in.") }
    var reasonCategory by remember { mutableStateOf("Regular Duty") }
    var reasonDetails by remember { mutableStateOf("") }

    fun fetchLocation() {
        val fused = LocationServices.getFusedLocationProviderClient(context)
        fused.lastLocation
            .addOnSuccessListener { loc ->
                if (loc != null) {
                    gpsLat = loc.latitude
                    gpsLng = loc.longitude
                    gpsStatus = "GPS locked: ${"%.5f".format(loc.latitude)}, ${"%.5f".format(loc.longitude)}"
                } else {
                    gpsStatus = "GPS signal unavailable indoors. You may submit using Manual mode."
                }
            }
            .addOnFailureListener {
                gpsStatus = "Unable to read GPS location. Switched safely to fallback."
            }
    }

    val locationPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        val granted = grants[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            grants[Manifest.permission.ACCESS_COARSE_LOCATION] == true
        if (granted) {
            fetchLocation()
        } else {
            method = "Manual"
            gpsStatus = "Location permission denied. Switched gracefully to Manual attendance mode."
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Text("Digital & GPS Attendance", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        }

        if (state.hasPermission("attendance", "create")) {
            item {
                Card(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Mark Attendance (Syncs live with RMS Web)", fontWeight = FontWeight.Bold, fontSize = 14.sp)

                        if (selectedEmployeeId == 0) {
                            Text(
                                "Link your account to an Employee record in Reza HR Department to submit attendance.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.error
                            )
                        } else {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                FilterChip(selected = method == "GPS", onClick = { method = "GPS" }, label = { Text("GPS") })
                                FilterChip(selected = method == "Manual", onClick = { method = "Manual" }, label = { Text("Manual") })
                                FilterChip(selected = method == "QR", onClick = { method = "QR" }, label = { Text("QR") })
                            }

                            if (method == "GPS") {
                                OutlinedButton(
                                    onClick = {
                                        val fineOk = ContextCompat.checkSelfPermission(
                                            context,
                                            Manifest.permission.ACCESS_FINE_LOCATION
                                        ) == PackageManager.PERMISSION_GRANTED
                                        if (fineOk) {
                                            fetchLocation()
                                        } else {
                                            locationPermissionLauncher.launch(
                                                arrayOf(
                                                    Manifest.permission.ACCESS_FINE_LOCATION,
                                                    Manifest.permission.ACCESS_COARSE_LOCATION
                                                )
                                            )
                                        }
                                    },
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Icon(Icons.Default.MyLocation, contentDescription = null, modifier = Modifier.size(18.dp))
                                    Spacer(Modifier.width(8.dp))
                                    Text("Capture Current GPS Coordinates")
                                }
                                Text(gpsStatus, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }

                            OutlinedTextField(
                                value = reasonCategory,
                                onValueChange = { reasonCategory = it },
                                label = { Text("Reason Category (e.g., Regular Duty, Field Visit, Other)") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )

                            OutlinedTextField(
                                value = reasonDetails,
                                onValueChange = { reasonDetails = it },
                                label = { Text("Notes / Permission Details (optional)") },
                                modifier = Modifier.fillMaxWidth()
                            )

                            val today = LocalDate.now().toString()
                            val nowTime = LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"))
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                                Button(
                                    onClick = {
                                        onSubmitAttendance(
                                            AttendanceSubmitRequest(
                                                employeeId = selectedEmployeeId,
                                                attendanceDate = today,
                                                checkIn = nowTime,
                                                checkInMethod = method,
                                                gpsLat = gpsLat,
                                                gpsLng = gpsLng,
                                                gpsAddress = if (gpsLat != null) "GPS $gpsLat, $gpsLng" else "",
                                                reasonCategory = reasonCategory,
                                                reasonDetails = reasonDetails
                                            )
                                        )
                                    },
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Text("Check In ($nowTime)")
                                }
                                OutlinedButton(
                                    onClick = {
                                        onSubmitAttendance(
                                            AttendanceSubmitRequest(
                                                employeeId = selectedEmployeeId,
                                                attendanceDate = today,
                                                checkOut = nowTime,
                                                checkInMethod = method,
                                                gpsLat = gpsLat,
                                                gpsLng = gpsLng,
                                                reasonCategory = reasonCategory,
                                                reasonDetails = reasonDetails
                                            )
                                        )
                                    },
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Text("Check Out")
                                }
                            }
                        }
                    }
                }
            }
        }

        item {
            Text("Recent Attendance Log (${state.attendance.size})", fontWeight = FontWeight.Bold, fontSize = 15.sp)
        }

        if (state.attendance.isEmpty()) {
            item {
                Text("No attendance records yet.", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp)
            }
        } else {
            items(state.attendance.take(30)) { rec ->
                Card(shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(rec.employeeName ?: "Employee #${rec.employeeId}", fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                            Text(
                                "${rec.attendanceDate} · In: ${rec.checkIn ?: "--"} · Out: ${rec.checkOut ?: "--"}",
                                fontSize = 12.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Text(
                                "Method: ${rec.checkInMethod ?: "Manual"} · Hours: ${rec.workingHours}h",
                                fontSize = 11.sp,
                                color = RmsEmerald
                            )
                        }
                        AssistChip(onClick = {}, label = { Text(rec.status, fontSize = 11.sp) })
                    }
                }
            }
        }
    }
}

@Composable
fun LeaveScreen(
    state: RmsUiState,
    onCreateLeave: (LeaveCreateRequest) -> Unit,
    onReviewLeave: (Int, String, String) -> Unit
) {
    val defaultEmpId = state.linkedEmployee?.id ?: state.employees.firstOrNull()?.id ?: 0
    val today = LocalDate.now().toString()
    var leaveType by remember { mutableStateOf("Casual Leave") }
    var startDate by remember { mutableStateOf(today) }
    var endDate by remember { mutableStateOf(today) }
    var reason by remember { mutableStateOf("") }
    val canApprove = state.hasPermission("leave", "approve")

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Text("Leave & Permission Management", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        }

        if (state.hasPermission("leave", "create") && defaultEmpId > 0) {
            item {
                Card(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Submit Leave Request", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf("Casual Leave", "Sick Leave", "Annual Leave").forEach { t ->
                                FilterChip(selected = leaveType == t, onClick = { leaveType = t }, label = { Text(t.removeSuffix(" Leave"), fontSize = 11.sp) })
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = startDate,
                                onValueChange = { startDate = it },
                                label = { Text("Start (YYYY-MM-DD)") },
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = endDate,
                                onValueChange = { endDate = it },
                                label = { Text("End (YYYY-MM-DD)") },
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                        }
                        OutlinedTextField(
                            value = reason,
                            onValueChange = { reason = it },
                            label = { Text("Reason") },
                            modifier = Modifier.fillMaxWidth()
                        )
                        Button(
                            onClick = {
                                onCreateLeave(
                                    LeaveCreateRequest(
                                        employeeId = defaultEmpId,
                                        leaveType = leaveType,
                                        startDate = startDate,
                                        endDate = endDate,
                                        reason = reason.ifBlank { "Personal leave request" }
                                    )
                                )
                                reason = ""
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("Submit Leave Application")
                        }
                    }
                }
            }
        }

        item {
            Text("Leave Requests (${state.leaveRequests.size})", fontWeight = FontWeight.Bold, fontSize = 15.sp)
        }

        if (state.leaveRequests.isEmpty()) {
            item {
                Text("No leave requests found.", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp)
            }
        } else {
            items(state.leaveRequests) { req ->
                Card(shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(req.employeeName ?: "Employee #${req.employeeId}", fontWeight = FontWeight.SemiBold)
                            AssistChip(onClick = {}, label = { Text(req.status, fontSize = 11.sp) })
                        }
                        Text("${req.leaveType} · ${req.startDate} to ${req.endDate} (${req.durationDays}d)", fontSize = 12.sp)
                        Text(req.reason, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)

                        if (canApprove && req.status == "Pending") {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 4.dp)) {
                                Button(
                                    onClick = { onReviewLeave(req.id, "Approved", "Approved via RMS Android") },
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Icon(Icons.Default.Check, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("Approve", fontSize = 12.sp)
                                }
                                OutlinedButton(
                                    onClick = { onReviewLeave(req.id, "Rejected", "Rejected via RMS Android") },
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Icon(Icons.Default.Close, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("Reject", fontSize = 12.sp)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
