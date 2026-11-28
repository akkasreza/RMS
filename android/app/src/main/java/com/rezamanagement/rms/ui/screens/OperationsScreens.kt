package com.rezamanagement.rms.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rezamanagement.rms.data.model.ActivityLogCreateRequest
import com.rezamanagement.rms.data.model.IjtimaCreateRequest
import com.rezamanagement.rms.data.model.QafilaCreateRequest
import com.rezamanagement.rms.ui.viewmodel.RmsUiState
import java.time.LocalDate

@Composable
fun OperationsScreen(
    state: RmsUiState,
    onUpdateTask: (Int, String, Int) -> Unit,
    onLogActivity: (ActivityLogCreateRequest) -> Unit,
    onCreateQafila: (QafilaCreateRequest) -> Unit,
    onCreateIjtima: (IjtimaCreateRequest) -> Unit
) {
    var activeTab by remember { mutableIntStateOf(0) }
    val tabs = listOf("Tasks", "12 Activities", "Qafila", "Ijtima")
    val defaultEmpId = state.linkedEmployee?.id ?: state.employees.firstOrNull()?.id ?: 0
    val today = LocalDate.now().toString()

    Column(modifier = Modifier.fillMaxSize()) {
        ScrollableTabRow(selectedTabIndex = activeTab, edgePadding = 12.dp) {
            tabs.forEachIndexed { idx, label ->
                Tab(selected = activeTab == idx, onClick = { activeTab = idx }, text = { Text(label) })
            }
        }

        when (activeTab) {
            0 -> {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    item { Text("Tasks & Targets (${state.tasks.size})", fontWeight = FontWeight.Bold, fontSize = 16.sp) }
                    if (state.tasks.isEmpty()) {
                        item { Text("No tasks assigned yet.", fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    } else {
                        items(state.tasks) { task ->
                            Card(shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text(task.title, fontWeight = FontWeight.SemiBold)
                                    Text("Priority: ${task.priority} · Due: ${task.dueDate ?: "—"} · ${task.status}", fontSize = 12.sp)
                                    LinearProgressIndicator(
                                        progress = { (task.progressPercent / 100f).coerceIn(0f, 1f) },
                                        modifier = Modifier.fillMaxWidth()
                                    )
                                    if (task.status != "Completed") {
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            OutlinedButton(onClick = { onUpdateTask(task.id, "In Progress", 50) }) { Text("50%", fontSize = 11.sp) }
                                            Button(onClick = { onUpdateTask(task.id, "Completed", 100) }) { Text("Mark Complete", fontSize = 11.sp) }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            1 -> {
                var selectedCatId by remember(state.activityCategories) {
                    mutableIntStateOf(state.activityCategories.firstOrNull()?.id ?: 0)
                }
                var targetVal by remember { mutableStateOf("10") }
                var achievedVal by remember { mutableStateOf("8") }

                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    if (state.hasPermission("activities", "create") && defaultEmpId > 0 && selectedCatId > 0) {
                        item {
                            Card(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text("Log Configurable Activity", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                    val selectedLabel = state.activityCategories.find { it.id == selectedCatId }?.labelEn ?: "Category"
                                    Text("Selected: $selectedLabel", fontSize = 12.sp, color = MaterialTheme.colorScheme.primary)
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        OutlinedTextField(value = targetVal, onValueChange = { targetVal = it }, label = { Text("Target") }, modifier = Modifier.weight(1f))
                                        OutlinedTextField(value = achievedVal, onValueChange = { achievedVal = it }, label = { Text("Achieved") }, modifier = Modifier.weight(1f))
                                    }
                                    Button(
                                        onClick = {
                                            onLogActivity(
                                                ActivityLogCreateRequest(
                                                    employeeId = defaultEmpId,
                                                    categoryId = selectedCatId,
                                                    activityDate = today,
                                                    targetValue = targetVal.toDoubleOrNull() ?: 10.0,
                                                    achievedValue = achievedVal.toDoubleOrNull() ?: 0.0
                                                )
                                            )
                                        },
                                        modifier = Modifier.fillMaxWidth()
                                    ) { Text("Submit Activity Entry") }
                                }
                            }
                        }
                    }
                    items(state.activityLogs) { log ->
                        Card(shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Text(log.categoryLabelEn ?: "Activity #${log.categoryId}", fontWeight = FontWeight.SemiBold)
                                Text("${log.activityDate} · ${log.achievedValue}/${log.targetValue} (${log.achievementPercent}%)", fontSize = 12.sp)
                            }
                        }
                    }
                }
            }

            2 -> {
                var qTitle by remember { mutableStateOf("") }
                var qDest by remember { mutableStateOf("") }
                var qLeader by remember { mutableStateOf("") }
                var qParticipants by remember { mutableStateOf("5") }

                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    if (state.hasPermission("qafila", "create")) {
                        item {
                            Card(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text("Schedule Qafila", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                    OutlinedTextField(value = qTitle, onValueChange = { qTitle = it }, label = { Text("Qafila Title") }, modifier = Modifier.fillMaxWidth())
                                    OutlinedTextField(value = qDest, onValueChange = { qDest = it }, label = { Text("Destination") }, modifier = Modifier.fillMaxWidth())
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        OutlinedTextField(value = qLeader, onValueChange = { qLeader = it }, label = { Text("Leader") }, modifier = Modifier.weight(1f))
                                        OutlinedTextField(value = qParticipants, onValueChange = { qParticipants = it }, label = { Text("Participants") }, modifier = Modifier.weight(1f))
                                    }
                                    Button(
                                        onClick = {
                                            if (qTitle.isNotBlank() && qDest.isNotBlank()) {
                                                onCreateQafila(
                                                    QafilaCreateRequest(
                                                        title = qTitle,
                                                        startDate = today,
                                                        endDate = today,
                                                        durationDays = 3,
                                                        destination = qDest,
                                                        leaderName = qLeader,
                                                        participantCount = qParticipants.toIntOrNull() ?: 1
                                                    )
                                                )
                                                qTitle = ""
                                                qDest = ""
                                            }
                                        },
                                        modifier = Modifier.fillMaxWidth()
                                    ) { Text("Save Qafila") }
                                }
                            }
                        }
                    }
                    items(state.qafilas) { q ->
                        Card(shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Text(q.title, fontWeight = FontWeight.SemiBold)
                                Text("${q.destination} · ${q.startDate} (${q.durationDays}d) · ${q.participantCount} members · ${q.status}", fontSize = 12.sp)
                            }
                        }
                    }
                }
            }

            3 -> {
                var iTitle by remember { mutableStateOf("") }
                var iLocation by remember { mutableStateOf("") }
                var iAttendees by remember { mutableStateOf("50") }

                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    if (state.hasPermission("ijtima", "create")) {
                        item {
                            Card(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text("Record Ijtima / Event", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                    OutlinedTextField(value = iTitle, onValueChange = { iTitle = it }, label = { Text("Event Title") }, modifier = Modifier.fillMaxWidth())
                                    OutlinedTextField(value = iLocation, onValueChange = { iLocation = it }, label = { Text("Location") }, modifier = Modifier.fillMaxWidth())
                                    OutlinedTextField(value = iAttendees, onValueChange = { iAttendees = it }, label = { Text("Attendees") }, modifier = Modifier.fillMaxWidth())
                                    Button(
                                        onClick = {
                                            if (iTitle.isNotBlank() && iLocation.isNotBlank()) {
                                                onCreateIjtima(
                                                    IjtimaCreateRequest(
                                                        title = iTitle,
                                                        ijtimaType = "Weekly",
                                                        eventDate = today,
                                                        location = iLocation,
                                                        attendeeCount = iAttendees.toIntOrNull() ?: 0
                                                    )
                                                )
                                                iTitle = ""
                                                iLocation = ""
                                            }
                                        },
                                        modifier = Modifier.fillMaxWidth()
                                    ) { Text("Save Ijtima") }
                                }
                            }
                        }
                    }
                    items(state.ijtimas) { ij ->
                        Card(shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Text(ij.title, fontWeight = FontWeight.SemiBold)
                                Text("${ij.ijtimaType} · ${ij.eventDate} · ${ij.location} · ${ij.attendeeCount} attendees", fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
        }
    }
}
