package org.hssplanner.study

import android.app.DatePickerDialog
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import java.time.LocalDate
import java.time.ZoneId

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun AccountPlanEditor(
    engine: StudyEngine,
    today: LocalDate,
    current: AccountRecovery?,
    close: () -> Unit,
    create: (StudySettings, Int, Set<String>) -> Unit,
) {
    val context = LocalContext.current
    var settings by remember { mutableStateOf(StudySettings("+2", null, 210)) }
    var exams by remember { mutableStateOf<List<StudyExamOption>>(emptyList()) }
    val exam = exams.find { it.id == settings.examCycle }
    val term = exam?.term ?: 3
    var chapters by remember { mutableStateOf<List<StudyPlanChapter>>(emptyList()) }
    var selected by remember { mutableStateOf<Set<String>>(emptySet()) }
    var step by remember { mutableStateOf(1) }
    var error by remember { mutableStateOf<String?>(null) }
    var activeSubject by remember { mutableStateOf("Computer Science") }

    LaunchedEffect(settings.grade, settings.secondLanguage, today) {
        try {
            exams = engine.exams(settings.grade, settings.secondLanguage, today)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            error = "Couldn’t load exam presets. You can choose a custom date."
        }
    }
    LaunchedEffect(settings.grade, term, step) {
        if (step != 2) return@LaunchedEffect
        try {
            chapters = engine.planChapters(settings.grade, term)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            error = "Couldn’t load the chapters. Update Android System WebView and try again."
        }
    }

    AlertDialog(
        onDismissRequest = close,
        title = { Text(if (step == 1) "Set up account timetable" else "Choose chapters to study") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                if (step == 1) {
                    current?.let { Text("Your current timetable will be saved as a recovery copy when you create the new plan.") }
                    Text("Class", style = MaterialTheme.typography.labelLarge)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        for ((grade, label) in listOf("+1" to "Plus One", "+2" to "Plus Two")) {
                            FilterChip(settings.grade == grade, onClick = {
                                if (settings.grade != grade) {
                                    exams = emptyList()
                                    selected = emptySet()
                                    settings = settings.copy(grade = grade, examCycle = "custom", exam = null)
                                }
                            }, label = { Text(label) })
                        }
                    }
                    Text("English is included. Choose your second language.")
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        for (language in listOf("Malayalam", "Hindi", "Other language")) {
                            FilterChip(settings.secondLanguage == language,
                                onClick = { settings = settings.copy(secondLanguage = language) },
                                label = { Text(language) })
                        }
                    }
                    for (option in exams) {
                        FilterChip(settings.examCycle == option.id, onClick = {
                            if (settings.examCycle != option.id) selected = emptySet()
                            settings = settings.copy(exam = option.date, examCycle = option.id)
                        }, label = {
                            Text(option.title + " · " + (if (option.papers.isEmpty()) "${option.begins.studyDate()}–" else "") +
                                option.date.studyDate())
                        })
                    }
                    OutlinedButton(onClick = {
                        val date = settings.exam ?: today.plusMonths(3)
                        DatePickerDialog(context, { _, year, month, day ->
                            if (settings.examCycle != "custom") selected = emptySet()
                            settings = settings.copy(exam = LocalDate.of(year, month + 1, day), examCycle = "custom")
                        }, date.year, date.monthValue - 1, date.dayOfMonth).apply {
                            datePicker.minDate = today.plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
                            datePicker.maxDate = today.plusDays(499).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
                        }.show()
                    }) { Text(settings.exam?.takeIf { settings.examCycle == "custom" }?.studyDate() ?: "Choose a custom date") }
                    if (exam?.papers?.isEmpty() == true) Text("Confirm individual paper dates with your school.")
                    exam?.papers?.forEach { Text("${it.date.studyDate()} · ${it.title} · ${it.time}") }
                } else {
                    val subjects = chapters.map { it.subject }.distinct()
                    current?.let { Text("Replace ${it.description} and keep a recovery copy.") }
                    Text("${selected.size} selected")
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        for (subject in subjects) FilterChip(
                            selected = activeSubject == subject, onClick = { activeSubject = subject }, label = { Text(subject) },
                        )
                    }
                    TextButton(onClick = { selected = chapters.map { it.id }.toSet() }, enabled = chapters.isNotEmpty()) {
                        Text("Select all exam chapters")
                    }
                    for (chapter in chapters.filter { it.subject == activeSubject }) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(chapter.id in selected, onCheckedChange = { checked ->
                                selected = if (checked) selected + chapter.id else selected - chapter.id
                            })
                            Text(chapter.name)
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                enabled = if (step == 1) settings.exam?.isAfter(today) == true else selected.isNotEmpty(),
                onClick = {
                    if (step == 1) { error = null; step = 2 }
                    else create(settings, term, selected)
                },
            ) { Text(if (step == 1) "Next" else if (current == null) "Create plan" else "Replace plan") }
        },
        dismissButton = {
            TextButton(onClick = { if (step == 1) close() else { error = null; step = 1 } }) {
                Text(if (step == 1) "Cancel" else "Back")
            }
        },
    )
}

@Composable
internal fun AccountTimetable(state: Map<String, Any>, today: LocalDate, close: () -> Unit) {
    val plan = remember(state) { (state["plan"] as? List<*>).orEmpty().filterIsInstance<Map<*, *>>() }
    var showPast by remember { mutableStateOf(false) }
    val dates = if (showPast) plan else plan.filter { (it["date"] as? String).orEmpty() >= today.toString() }
    AlertDialog(
        onDismissRequest = close,
        title = { Text("Account timetable") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(AccountRecovery(state, state["lastModified"] as? String).description)
                TextButton(onClick = { showPast = !showPast }) {
                    Text(if (showPast) "Upcoming days only" else "Include past days")
                }
                if (dates.isEmpty()) Text("There are no scheduled days left.")
                else LazyColumn(Modifier.weight(1f, fill = false), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(dates) { day ->
                        val date = day["date"] as? String
                        val title = date?.let { runCatching { LocalDate.parse(it).studyDate() }.getOrNull() }
                        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(title ?: "Study day", style = MaterialTheme.typography.labelLarge)
                            val papers = (day["officialExams"] as? List<*>).orEmpty().filterIsInstance<Map<*, *>>()
                            for (paper in papers) Text(listOfNotNull(paper["paperTitle"], paper["time"]).joinToString(" · "))
                            val tasks = (day["tasks"] as? List<*>).orEmpty().filterIsInstance<Map<*, *>>()
                            for (task in tasks) {
                                val status = if (task["completed"] == true) "Done" else "${task["estimatedMinutes"] ?: 0} min"
                                Text(listOfNotNull(task["subject"], task["chapterName"], status).joinToString(" · "))
                            }
                            if (tasks.isEmpty() && papers.isEmpty()) Text(if (day["isRestDay"] == true) "Rest day" else "No tasks scheduled")
                        }
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = close) { Text("Close") } },
    )
}
