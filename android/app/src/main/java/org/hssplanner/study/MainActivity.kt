package org.hssplanner.study

import android.Manifest
import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.google.firebase.auth.FirebaseUser
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeFormatterBuilder
import java.time.format.FormatStyle
import java.time.format.TextStyle
import java.time.temporal.ChronoUnit
import java.util.Locale

class MainActivity : ComponentActivity() {
    private var today by mutableStateOf(LocalDate.now())

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MaterialTheme(colorScheme = studyColors) {
                Surface(color = MaterialTheme.colorScheme.background) {
                    StudyHome(today)
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        val currentDate = LocalDate.now()
        if (currentDate != today) today = currentDate
        StudyReminders.refresh(this)
    }
}

private val studyColors = darkColorScheme(
    primary = Color(0xFFA4E9CD),
    onPrimary = Color(0xFF08291F),
    background = Color(0xFF101815),
    surface = Color(0xFF1B2822),
    onSurface = Color(0xFFE9F2EC),
    onSurfaceVariant = Color(0xFFC0D0C7),
    outline = Color(0xFF8EA598),
)

@Composable
private fun StudyHome(today: LocalDate) {
    val context = LocalContext.current
    val application = context.applicationContext
    val scope = rememberCoroutineScope()
    val store = remember { StudyStore(application) }
    val engine = remember { StudyEngine(application) }
    val account = remember { StudyAccount.connect(application) }
    val online = rememberOnline()
    var user by remember { mutableStateOf<FirebaseUser?>(null) }
    var useAccountPlan by remember { mutableStateOf(false) }
    var chooseForUser by remember { mutableStateOf<FirebaseUser?>(null) }
    val uid = user?.uid?.takeIf { useAccountPlan }
    var accountPlanLoaded by remember(uid) { mutableStateOf(false) }
    var editTimetable by remember(uid) { mutableStateOf(false) }
    var viewTimetable by remember(uid) { mutableStateOf(false) }
    var timetableAction by remember(uid) { mutableStateOf(false) }
    var recoveryPreview by remember(uid) { mutableStateOf<RecoveryPreview?>(null) }
    var timetableMessage by remember(uid) { mutableStateOf<String?>(null) }
    var cloudData by remember(uid) { mutableStateOf<Map<String, Any>?>(null) }
    var synced by remember(uid) { mutableStateOf(false) }
    var accountMessage by remember { mutableStateOf<String?>(null) }
    var signingIn by remember { mutableStateOf(false) }
    var settings by remember { mutableStateOf(store.settings()) }
    var reminder by remember { mutableStateOf(StudyReminders.load(application)) }
    var showSettings by remember { mutableStateOf(false) }
    var showTimeChoices by remember(today) { mutableStateOf(false) }
    var quickMinutes by remember(today, uid) { mutableStateOf<Int?>(null) }
    var extraStudy by remember(today, uid) { mutableStateOf(false) }
    var progress by remember(uid) { mutableStateOf(store.progress(uid)) }
    var pendingVersion by remember(uid) { mutableIntStateOf(0) }
    var retry by remember { mutableIntStateOf(0) }
    var agenda by remember(uid) { mutableStateOf<StudyAgenda?>(null) }
    var sessionLoading by remember(uid) { mutableStateOf(false) }
    var sessionError by remember(uid) { mutableStateOf(false) }
    val cloudProfile = remember(cloudData, today) { parseCloudPlan(cloudData, today) }
    val studySettings = if (uid == null) settings else StudySettings(
        cloudProfile?.grade ?: "+2", cloudProfile?.exam, cloudProfile?.minutes?.takeIf { it > 0 } ?: 30,
        cloudProfile?.examCycle ?: "custom", cloudProfile?.secondLanguage ?: "Other language",
    )
    val todayAsDateTime = today.studyDate()
    var exams by remember(studySettings.grade, studySettings.secondLanguage, today) {
        mutableStateOf<List<StudyExamOption>>(emptyList())
    }
    var verifiedComputerScienceDate by remember(studySettings.grade, studySettings.examCycle) {
        mutableStateOf<LocalDate?>(null)
    }
    LaunchedEffect(studySettings.grade, studySettings.examCycle, studySettings.secondLanguage, today, retry) {
        try {
            exams = engine.exams(studySettings.grade, studySettings.secondLanguage, today)
            verifiedComputerScienceDate = engine.computerScienceDate(studySettings.grade, studySettings.examCycle)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            exams = emptyList()
            verifiedComputerScienceDate = null
        }
    }
    val cloud = remember(cloudData, today, verifiedComputerScienceDate) {
        parseCloudPlan(cloudData, today, verifiedComputerScienceDate)
    }
    val chosenExam = exams.find { it.id == studySettings.examCycle }
    val profile = studySettings.copy(
        exam = verifiedComputerScienceDate ?: studySettings.exam,
        minutes = quickMinutes ?: studySettings.minutes,
    )
    val days = profile.exam?.let { ChronoUnit.DAYS.between(today, it) }
    val completed = progress.values.filter { it.phase == "done" }.map { it.entryId }.toSet()
    fun StudyProgress.savedBeforeToday(): Boolean =
        Instant.parse(updatedAt).atZone(ZoneId.systemDefault()).toLocalDate().isBefore(today)
    val completedBeforeToday = progress.values.filter { it.phase == "done" && it.savedBeforeToday() }.map { it.entryId }.toSet()
    val weak = progress.values.filter { it.result == "review-again" && it.savedBeforeToday() }.map { it.entryId }.toSet()
    val sprintDays = if (days == null || days !in 0L..7L) emptyMap() else if (cloud != null) {
        quickMinutes?.let { cloud.sprintDays + (today to it) } ?: cloud.sprintDays
    } else {
        (0L..days).associate { offset -> today.plusDays(offset) to if (offset == 0L) profile.minutes else settings.minutes }
    }
    val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        StudyReminders.schedule(application)
    }

    DisposableEffect(engine, account) {
        val state = account?.observeUser { signedIn ->
            user = signedIn
            chooseForUser = null
            val preference = signedIn?.let { store.preferredAccountPlan(it.uid) }
            useAccountPlan = signedIn != null && (preference ?: (store.settings().exam == null && store.progress(null).isEmpty()))
            if (signedIn != null && preference == null && !useAccountPlan) chooseForUser = signedIn
        }
        onDispose {
            state?.close()
            engine.close()
        }
    }

    DisposableEffect(account, uid) {
        val plan = uid?.let { account?.observePlan(it) { value ->
            if (user?.uid == it && useAccountPlan) {
                cloudData = value
                accountPlanLoaded = true
            }
        } }
        val records = uid?.let {
            account?.observeProgress(it) { updates ->
                store.acceptRemote(uid, updates)
                if (user?.uid == uid && useAccountPlan) progress = store.progress(uid)
            }
        }
        onDispose {
            plan?.close()
            records?.close()
        }
    }

    LaunchedEffect(account, uid, online, pendingVersion, retry) {
        if (account != null && uid != null && online) {
            synced = false
            try {
                for (record in store.pending(uid).values) {
                    val accepted = account.save(uid, record)
                    store.acceptRemote(uid, listOf(accepted))
                    store.acknowledge(uid, record)
                }
                progress = store.progress(uid)
                synced = true
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                synced = false
            }
        }
    }

    LaunchedEffect(uid, profile, today, completed, completedBeforeToday, weak, cloud, sprintDays, extraStudy, chosenExam?.term, online, retry) {
        agenda = null
        sessionError = false
        if (days == null || days < 0) {
            sessionLoading = false
            return@LaunchedEffect
        }
        sessionLoading = true
        try {
            agenda = engine.agenda(profile, today, days.toInt(), completed, completedBeforeToday, weak,
                if (extraStudy) cloud?.upcomingTasks else cloud?.tasksToday,
                if (extraStudy) emptyMap() else sprintDays,
                cloud?.sprintTerm ?: chosenExam?.term, cloud?.sprintTaskIds, !online,
                useFullBudget = quickMinutes != null || uid == null, allowFutureStart = true)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            sessionError = true
        } finally {
            sessionLoading = false
        }
    }

    fun checkpoint(session: StudySession, phase: String, result: String? = null) {
        val now = Instant.now()
        val previous = progress[session.entryId]?.updatedAt?.let(Instant::parse)
        val time = if (previous == null) now else maxOf(now, previous.plusMillis(1))
        val record = StudyProgress(session.entryId, phase, result, checkpointDate.format(time))
        store.saveCheckpoint(uid, record)
        progress = store.progress(uid)
        pendingVersion += 1
    }

    fun startTimetableAction(action: suspend () -> String?) {
        if (timetableAction) return
        timetableAction = true
        val originalUid = uid
        scope.launch {
            try {
                val message = action()
                if (user?.uid == originalUid && useAccountPlan) timetableMessage = message
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if (user?.uid == originalUid && useAccountPlan) timetableMessage =
                    if (error.hasTimetableChange()) "Your timetable changed. Open a fresh preview and try again."
                    else "Couldn’t save or load the account timetable. Check your connection and try again."
            } finally {
                timetableAction = false
            }
        }
    }

    fun openPlan(accountUser: FirebaseUser, useAccount: Boolean) {
        if (user?.uid != accountUser.uid) return
        store.chooseAccountPlan(accountUser.uid, useAccount)
        useAccountPlan = useAccount
        chooseForUser = null
    }

    chooseForUser?.let { signedIn ->
        AlertDialog(
            onDismissRequest = { openPlan(signedIn, false) },
            title = { Text("Which plan do you want to open?") },
            text = { Text("Your guest plan stays on this device. You can switch plans in Settings.") },
            confirmButton = { TextButton(onClick = { openPlan(signedIn, true) }) { Text("Open account plan") } },
            dismissButton = { TextButton(onClick = { openPlan(signedIn, false) }) { Text("Keep guest plan") } },
        )
    }

    if (editTimetable && uid != null && account != null) {
        val expected = remember { cloudData }
        AccountPlanEditor(engine, today, expected?.let { AccountRecovery(it, it["lastModified"] as? String) },
            close = { editTimetable = false },
            create = { planSettings, term, chapters ->
                editTimetable = false
                startTimetableAction {
                    val timetable = engine.buildPlan(planSettings, today, term, chapters)
                    if (user?.uid == uid && useAccountPlan) {
                        account.createPlan(uid, expected, timetable)
                        showSettings = false
                        "Account timetable created."
                    } else null
                }
            },
        )
    }
    if (viewTimetable && cloudData != null) {
        AccountTimetable(cloudData.orEmpty(), today) { viewTimetable = false }
    }
    recoveryPreview?.let { preview ->
        if (uid != null && account != null) AlertDialog(
            onDismissRequest = { recoveryPreview = null },
            title = { Text("Restore this account timetable?") },
            text = { Text(preview.recovery.description + ". This replaces the current account timetable.") },
            confirmButton = { TextButton(onClick = {
                recoveryPreview = null
                startTimetableAction {
                    account.restorePlan(uid, preview)
                    showSettings = false
                    "Timetable restored to your account."
                }
            }) { Text("Restore this copy") } },
            dismissButton = { TextButton(onClick = { recoveryPreview = null }) { Text("Keep current plan") } },
        )
    }
    timetableMessage?.let { message ->
        AlertDialog(
            onDismissRequest = { timetableMessage = null },
            title = { Text("Account timetable") }, text = { Text(message) },
            confirmButton = { TextButton(onClick = { timetableMessage = null }) { Text("OK") } },
        )
    }

    BackHandler(showSettings) { showSettings = false }
    androidx.compose.foundation.layout.BoxWithConstraints(
        Modifier.fillMaxSize().padding(horizontal = 20.dp),
        contentAlignment = Alignment.TopCenter,
    ) {
        val width = minOf(maxWidth, 540.dp)
        Column(
            Modifier.size(width = width, height = maxHeight)
                .padding(WindowInsets.safeDrawing.asPaddingValues())
                .verticalScroll(rememberScrollState())
                .padding(vertical = 18.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text("HSS Planner", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                TextButton(onClick = { showSettings = !showSettings }) {
                    Text(if (showSettings) "Today" else "Settings")
                }
            }
            if (showSettings) {
                StudyConfiguration(
                    settings = studySettings,
                    exams = exams,
                    today = today,
                    usingAccount = uid != null,
                    switchPlan = { user?.let { openPlan(it, !useAccountPlan) } },
                    accountTimetableReady = accountPlanLoaded,
                    timetableAction = timetableAction,
                    createAccountPlan = { editTimetable = true },
                    viewAccountPlan = if (cloudData != null) ({ viewTimetable = true }) else null,
                    recovery = {
                        if (uid != null && account != null) startTimetableAction {
                            val preview = account.recovery(uid)
                            if (user?.uid != uid || !useAccountPlan) null
                            else if (preview == null) "There’s no recovery copy for this account."
                            else { recoveryPreview = preview; null }
                        }
                    },
                    onSettings = { settings = it; store.save(it); quickMinutes = null },
                    reminder = reminder,
                    onReminder = {
                        reminder = it
                        StudyReminders.save(application, it)
                        if (it.enabled && Build.VERSION.SDK_INT >= 33 &&
                            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) !=
                            android.content.pm.PackageManager.PERMISSION_GRANTED) {
                            permissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                        }
                    },
                    user = user,
                    accountAvailable = account != null,
                    signingIn = signingIn,
                    accountMessage = accountMessage,
                    signIn = {
                        scope.launch {
                            signingIn = true
                            accountMessage = null
                            try {
                                if (account?.signIn(context) == false) {
                                    accountMessage = "No Google account was available. Add one in Android Settings to sync."
                                }
                            } catch (cancelled: CancellationException) {
                                throw cancelled
                            } catch (_: Exception) {
                                accountMessage = "Couldn’t sign in. You can keep studying on this device."
                            } finally {
                                signingIn = false
                            }
                        }
                    },
                    signOut = {
                        scope.launch {
                            accountMessage = null
                            try {
                                account?.signOut(context)
                            } catch (cancelled: CancellationException) {
                                throw cancelled
                            } catch (_: Exception) {
                                accountMessage = "Signed out of HSS Planner. Android couldn’t clear the saved account choice."
                            }
                        }
                    },
                )
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Text(when (profile.grade) {
                        "+1" -> "Plus One · Computer Science"
                        "+2" -> "Plus Two · Computer Science"
                        else -> "Plus One and Plus Two · Computer Science"
                    },
                        style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                    Text("Today", style = MaterialTheme.typography.displaySmall)
                    Text(if (uid != null) "Account plan · $todayAsDateTime" else "Guest plan · $todayAsDateTime",
                        style = MaterialTheme.typography.labelMedium)
                    if (uid != null && cloud != null) {
                        Text("English · ${studySettings.secondLanguage}")
                        TextButton(onClick = { viewTimetable = true }) { Text("View account timetable") }
                    }
                    if (days != null && days >= 0) {
                        Text(if (days == 0L) "Exam day · ${profile.minutes} min available"
                            else "$days days to exam · ${profile.minutes} min available")
                    }
                    if (!online) Text("Offline study", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    if (uid != null && !synced) {
                        TextButton(onClick = { retry++ }, enabled = online) { Text("Sync pending · Retry") }
                    }
                }
                val active = agenda?.session
                val sprint = agenda?.sprint
                if (sprint != null) Text("Computer Science exam sprint",
                    style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                when {
                    uid != null && !accountPlanLoaded -> MessageCard(
                        "Opening account plan", if (online) "Looking for your Computer Science plan."
                            else "Connect to load your account plan, or open your guest plan in Settings.",
                    ) { TextButton(onClick = { showSettings = true }) { Text("Settings") } }
                    uid != null && cloud == null -> MessageCard(
                        "No Computer Science plan on this account",
                        "Create a Plus One or Plus Two Computer Science timetable, or look for an account recovery copy.",
                    ) {
                        Button(onClick = { editTimetable = true }, enabled = !timetableAction) { Text("Create account plan") }
                        TextButton(onClick = { showSettings = true }) { Text("Find a recovery copy") }
                    }
                    days == null || days < 0 -> MessageCard(
                        if (days == null) "Set up your study plan" else "Choose your next exam",
                        if (uid != null) "Choose your next exam and the chapters you want to study." else "Pick your class, exam date and daily study time.",
                    ) { Button(onClick = {
                        if (uid != null) editTimetable = true else showSettings = true
                    }, enabled = !timetableAction) { Text(if (uid != null) "Set up account plan" else "Set up study") } }
                    sessionLoading -> Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                    sessionError -> MessageCard("Couldn’t load today’s session",
                        "Update Android System WebView and try again.") {
                        Button(onClick = { retry++ }) { Text("Retry") }
                    }
                    active == null && sprint != null -> MessageCard(
                        if (sprint.parts.any { it.date == today }) "Today’s sprint is complete" else "Your next sprint part",
                        sprint.parts.firstOrNull { it.date > today }?.let {
                            "Next part · ${it.date.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM))}"
                        } ?: "Review a topic you want to strengthen before your exam.",
                    ) {}
                    active == null -> MessageCard("No guided task scheduled",
                        "Review an upcoming topic or change the time available today.") {
                        if (!extraStudy && (cloud?.upcomingTasks?.length() ?: 0) > 0) {
                            Button(onClick = { extraStudy = true }) { Text("Study Computer Science now") }
                        }
                    }
                    else -> StudySessionCard(active, progress[active.entryId]) { phase, result ->
                        checkpoint(active, phase, result)
                    }
                }
                if (days != null && days >= 0) {
                    TextButton(onClick = { showTimeChoices = !showTimeChoices }) {
                        Text(if (showTimeChoices) "Hide time options" else "Change today’s time")
                    }
                    if (showTimeChoices) TimeOptions(profile.minutes) { quickMinutes = it; showTimeChoices = false }
                }
                if (sprint != null) StudySprintOverview(sprint, today,
                    showTermTwoMock = online && profile.grade == "+1" && (cloud?.sprintTerm ?: chosenExam?.term) == 2)
            }
        }
    }
}

@Composable
private fun StudySprintOverview(sprint: StudySprint, today: LocalDate, showTermTwoMock: Boolean) {
    val context = LocalContext.current
    var expanded by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Text(sprint.title ?: "Targeted review", style = MaterialTheme.typography.titleMedium)
        Text("${sprint.parts.size} ${if (sprint.parts.size == 1) "part" else "parts"} · ${sprint.minutes} min")
        TextButton(onClick = { expanded = !expanded }) {
            Text(if (expanded) "Hide sprint plan" else "View sprint plan")
        }
        if (expanded) {
            Text("${sprint.coveredChapters}/${sprint.totalChapters} chapters · ${sprint.coveredTopics}/${sprint.totalTopics} topics")
            if (showTermTwoMock) {
                TextButton(onClick = {
                    context.openHttps(Uri.parse("https://www.hsslive.in/2026/11/plusone-cs-question-builder.html"))
                }) { Text("Extra practice · ACT Kerala Term 2 mock") }
            }
            sprint.parts.forEachIndexed { index, part ->
                val date = if (part.date == today) "Today" else part.date.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM))
                Text("Part ${index + 1} · $date · ${part.minutes} min · ${part.topics.size} topics")
                part.topics.forEach { topic ->
                    Text(listOfNotNull(topic.title, topic.channel, topic.window).joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }
}

internal val checkpointDate = DateTimeFormatterBuilder().appendInstant(3).toFormatter()

@Composable
private fun rememberOnline(): Boolean {
    val context = LocalContext.current
    val network = remember { context.getSystemService(ConnectivityManager::class.java) }
    fun hasInternet() = network.getNetworkCapabilities(network.activeNetwork)
        ?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
    var online by remember { mutableStateOf(hasInternet()) }
    DisposableEffect(network) {
        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(value: Network) { online = hasInternet() }
            override fun onLost(value: Network) { online = hasInternet() }
            override fun onCapabilitiesChanged(value: Network, capabilities: NetworkCapabilities) {
                online = hasInternet()
            }
        }
        network.registerDefaultNetworkCallback(callback)
        onDispose { network.unregisterNetworkCallback(callback) }
    }
    return online
}

private val studyMinuteOptions = listOf(5, 10, 30, 60, 120, 180, 240)

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TimeOptions(minutes: Int, onSelect: (Int) -> Unit) {
    var edit by remember { mutableStateOf(false) }
    Column {
        Text("Time available", style = MaterialTheme.typography.labelLarge)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            for (option in studyMinuteOptions) {
                FilterChip(selected = minutes == option, onClick = { onSelect(option) }, label = { Text("$option min") })
            }
            FilterChip(selected = minutes !in studyMinuteOptions, onClick = { edit = true },
                label = { Text(if (minutes in studyMinuteOptions) "Custom" else "$minutes min") })
        }
    }
    if (edit) {
        var value by remember { mutableStateOf(minutes.toString()) }
        val chosen = value.toIntOrNull()?.takeIf { it in 1..1440 }
        AlertDialog(
            onDismissRequest = { edit = false },
            title = { Text("Study time") },
            text = {
                OutlinedTextField(
                    value = value,
                    onValueChange = { value = it.filter(Char::isDigit).take(4) },
                    label = { Text("Minutes available") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    singleLine = true,
                )
            },
            confirmButton = {
                TextButton(enabled = chosen != null, onClick = {
                    chosen?.let(onSelect)
                    edit = false
                }) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { edit = false }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun MessageCard(title: String, detail: String, action: @Composable () -> Unit) {
    Card(Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(title, style = MaterialTheme.typography.headlineSmall)
            Text(detail)
            action()
        }
    }
}

@Composable
private fun StudySessionCard(
    session: StudySession,
    checkpoint: StudyProgress?,
    save: (String, String?) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var player by remember(session.entryId) { mutableStateOf<StudyVideo?>(null) }
    var showNotes by remember(session.entryId) { mutableStateOf(false) }
    val stages = session.steps.map { phase(it.type) }
    val requested = checkpoint?.phase ?: "ready"
    val shown = if (requested == "learn" && "learn" !in stages) "practice" else requested
    val next = when (shown) {
        "ready" -> session.steps.firstOrNull()
        "review" -> session.steps.firstOrNull { it.type == "review" }
        else -> session.steps.firstOrNull { phase(it.type) == shown }
    }
    val nextStage = stages.getOrNull(stages.indexOf(shown) + 1) ?: "review"
    val error: () -> Unit = { Toast.makeText(context, "No browser or YouTube app found", Toast.LENGTH_SHORT).show() }
    fun watch(video: StudyVideo) {
        if (video.wholeVideo) {
            if (!context.openYouTube(video)) error()
        } else player = video
    }

    Card(Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text(if (shown == "ready") "Your next session · ${session.minutes} min"
                else next?.let { "${it.title} · ${it.minutes} min" } ?: "Check what you remember",
                style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
            Text(session.title, style = MaterialTheme.typography.headlineSmall)
            if (shown == "ready") {
                Text(if (checkpoint?.result == "review-again") "Try this topic again with today’s study steps."
                    else if (next?.type == "practice") "Try a short exam-style question and check your answer."
                    else "Learn the topic, answer an exam-style question and check what you remember.")
                val lesson = next?.video
                Button(onClick = {
                    save(next?.let { phase(it.type) } ?: "review", null)
                    lesson?.let(::watch)
                }, modifier = Modifier.fillMaxWidth()) {
                    Text(if (lesson == null) "Start study" else if (lesson.wholeVideo) "Watch on YouTube" else "Watch this part")
                }
                if (lesson != null && session.fallbackNote != null) {
                    TextButton(onClick = {
                        showNotes = true
                        save("learn", null)
                    }) { Text("Use notes instead") }
                }
            } else if (shown == "review") {
                val practice = session.steps.firstOrNull { it.type == "practice" }
                practice?.question?.let { Text(it, style = MaterialTheme.typography.titleMedium) }
                practice?.answer?.let { Text(it) }
                Text(next?.body ?: "Can you explain the answer without looking at your notes?")
                Button(onClick = { save("done", "got-it") }, modifier = Modifier.fillMaxWidth()) {
                    Text("I got it")
                }
                OutlinedButton(onClick = { save("ready", "review-again") }, modifier = Modifier.fillMaxWidth()) {
                    Text("Review again")
                }
                practice?.sourceUrl?.let(Uri::parse)?.takeIf { it.scheme == "https" && !it.host.isNullOrBlank() }
                    ?.let { source -> TextButton(onClick = { context.openHttps(source) }) { Text("Original paper") } }
                practice?.answerKeyUrl?.let(Uri::parse)?.takeIf { it.scheme == "https" && !it.host.isNullOrBlank() }
                    ?.let { source -> TextButton(onClick = { context.openHttps(source) }) { Text("Official answer key") } }
                TextButton(onClick = {
                    val video = session.steps.firstNotNullOfOrNull { it.video }
                    val source = video?.let {
                        " Use the lesson at https://www.youtube.com/watch?v=${it.id}&t=${it.start}s through ${it.end} seconds if accessible."
                    }.orEmpty()
                    val prompt = "Quiz me one question at a time in Malayalam for Kerala DHSE ${session.grade} " +
                        "Computer Science: ${session.title}.$source Use English technical terms, wait for my response, " +
                        "then give marking points and one revision tip. Give me a recall question, a code or worked problem, " +
                        "and a marks-based exam question."
                    context.getSystemService(ClipboardManager::class.java)
                        .setPrimaryClip(ClipData.newPlainText("AI review prompt", prompt))
                    if (Build.VERSION.SDK_INT < 33) {
                        Toast.makeText(context, "Review prompt copied", Toast.LENGTH_SHORT).show()
                    }
                }) { Text("Copy Gemini review prompt") }
                TextButton(onClick = {
                    context.openHttps(Uri.parse("https://gemini.google.com/"))
                }) { Text("Open Gemini") }
            } else if (next != null) {
                val video = next.video
                next.body?.let { Text(it) }
                if (next.reference != null) Text(
                    listOfNotNull(next.reference, next.marks?.let { "$it marks" }).joinToString(" · "),
                    style = MaterialTheme.typography.labelMedium,
                )
                next.question?.let { Text(it, style = MaterialTheme.typography.titleMedium) }
                if (video != null && !showNotes) {
                    Text(if (video.wholeVideo) "${video.channel} · ${video.duration.studyTimestamp()}"
                        else "${video.channel} · ${video.start.studyTimestamp()} to ${video.end.studyTimestamp()}")
                    Button(onClick = { watch(video) }, modifier = Modifier.fillMaxWidth()) {
                        Text(if (video.wholeVideo) "Watch on YouTube" else "Watch this part")
                    }
                    OutlinedButton(onClick = { save(nextStage, null) }, modifier = Modifier.fillMaxWidth()) {
                        Text("I finished watching")
                    }
                    if (session.fallbackNote != null) {
                        TextButton(onClick = { showNotes = true }) { Text("Use notes instead") }
                    }
                } else if (shown == "practice" && next.answer != null) {
                    Button(onClick = { save("review", null) }, modifier = Modifier.fillMaxWidth()) {
                        Text("Show answer")
                    }
                } else {
                    if (showNotes) session.fallbackNote?.let { Text(it) }
                    val source = (if (showNotes) session.sourceUrl else next.sourceUrl)?.let(Uri::parse)
                    if (source?.scheme == "https" && !source.host.isNullOrBlank()) {
                        TextButton(onClick = { if (!context.openHttps(source)) error() }) { Text("Open source") }
                    }
                    if (shown == "learn" && session.grade == "+1") {
                        TextButton(onClick = {
                            if (!context.openHttps(Uri.parse("https://www.hsslive.in/2026/11/plusone-cs-notes-by-anagh.html"))) error()
                        }) { Text("Revised Plus One teacher notes") }
                    }
                    Button(onClick = { save(nextStage, null) }, modifier = Modifier.fillMaxWidth()) {
                        Text("Continue")
                    }
                }
            }
            player?.let { StudyPlayer(it, close = { player = null }, onError = error) }
            val chapter = session.notesChapter
            if (chapter != null) {
                TextButton(onClick = {
                    scope.launch {
                        val message = when (context.openChapterNotes(chapter)) {
                            PdfOpenResult.OPENED -> null
                            PdfOpenResult.NO_VIEWER -> "Install a PDF viewer to open the chapter notes."
                            PdfOpenResult.UNAVAILABLE -> "The chapter notes couldn’t open. Use the study note in this session."
                        }
                        if (message != null) Toast.makeText(context, message, Toast.LENGTH_LONG).show()
                    }
                }) { Text(if (shown == "review") "Chapter $chapter timed drill PDF · Page 2"
                    else "Chapter $chapter methods PDF · Page 1") }
            }
        }
    }
}

private fun phase(type: String): String = if (type == "watch" || type == "read") "learn" else type

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun StudyConfiguration(
    settings: StudySettings,
    exams: List<StudyExamOption>,
    today: LocalDate,
    usingAccount: Boolean,
    switchPlan: () -> Unit,
    accountTimetableReady: Boolean,
    timetableAction: Boolean,
    createAccountPlan: () -> Unit,
    viewAccountPlan: (() -> Unit)?,
    recovery: () -> Unit,
    onSettings: (StudySettings) -> Unit,
    reminder: ReminderSettings,
    onReminder: (ReminderSettings) -> Unit,
    user: FirebaseUser?,
    accountAvailable: Boolean,
    signingIn: Boolean,
    accountMessage: String?,
    signIn: () -> Unit,
    signOut: () -> Unit,
) {
    val context = LocalContext.current
    Text("Study settings", style = MaterialTheme.typography.headlineMedium)
    if (usingAccount) {
        Text("Your account timetable is available on Android and the web.")
        if (viewAccountPlan != null) TextButton(onClick = viewAccountPlan) { Text("View account timetable") }
        OutlinedButton(onClick = createAccountPlan, enabled = accountTimetableReady && !timetableAction) {
            Text("Create a new account plan")
        }
        TextButton(onClick = recovery, enabled = !timetableAction) { Text("Preview account recovery copy") }
    } else {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for ((grade, title) in listOf("+1" to "Plus One", "+2" to "Plus Two")) {
                FilterChip(settings.grade == grade, {
                    if (settings.grade != grade) onSettings(settings.copy(grade = grade,
                        exam = settings.exam.takeIf { settings.examCycle == "custom" }, examCycle = "custom"))
                }, { Text(title) })
            }
        }
        Text("English is included. Choose your second language.", style = MaterialTheme.typography.labelLarge)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (language in listOf("Malayalam", "Hindi", "Other language")) {
                FilterChip(settings.secondLanguage == language,
                    { onSettings(settings.copy(secondLanguage = language)) }, { Text(language) })
            }
        }
        for (exam in exams) {
            FilterChip(settings.examCycle == exam.id, { onSettings(settings.copy(exam = exam.date, examCycle = exam.id)) },
                { Text(exam.title + " · " + (if (exam.papers.isEmpty()) "${exam.begins.studyDate()}–" else "") + exam.date.studyDate()) })
        }
        OutlinedButton(onClick = {
            val date = settings.exam?.takeUnless { it.isBefore(today) } ?: today.plusMonths(3)
            DatePickerDialog(context, { _, year, month, day ->
                onSettings(settings.copy(exam = LocalDate.of(year, month + 1, day), examCycle = "custom"))
            }, date.year, date.monthValue - 1, date.dayOfMonth).apply {
                datePicker.minDate = today.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
            }.show()
        }) {
            Text(if (settings.examCycle == "custom" && settings.exam != null) "Custom · ${settings.exam.studyDate()}"
                else "Choose a custom date")
        }
    }
    exams.find { it.id == settings.examCycle }?.let { selected ->
        var showPapers by remember(selected.id) { mutableStateOf(false) }
        if (selected.papers.isEmpty()) Text("Confirm individual paper dates with your school.")
        else {
            TextButton(onClick = { showPapers = !showPapers }) { Text(if (showPapers) "Hide papers" else "View exam papers") }
            if (showPapers) selected.papers.forEach { Text("${it.date.studyDate()} · ${it.title} · ${it.time}") }
        }
    }
    if (!usingAccount) TimeOptions(settings.minutes) { onSettings(settings.copy(minutes = it)) }
    HorizontalDivider()
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text("Study reminders", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
        Switch(reminder.enabled, { onReminder(reminder.copy(enabled = it)) })
    }
    if (reminder.enabled) {
        OutlinedButton(onClick = {
            TimePickerDialog(context, { _, hour, minute ->
                onReminder(reminder.copy(time = LocalTime.of(hour, minute)))
            }, reminder.time.hour, reminder.time.minute, android.text.format.DateFormat.is24HourFormat(context)).show()
        }) { Text(reminder.time.format(DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT))) }
        FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            for (day in DayOfWeek.entries) {
                FilterChip(day in reminder.days, {
                    val days = if (day in reminder.days) reminder.days - day else reminder.days + day
                    onReminder(reminder.copy(days = days, enabled = days.isNotEmpty()))
                }, { Text(day.getDisplayName(TextStyle.SHORT, Locale.getDefault())) })
            }
        }
        Text("Android may deliver reminders a little after the selected time.")
        if (!StudyReminders.canNotify(context)) Text("Allow notifications in Android Settings to get reminders.")
    }
    HorizontalDivider()
    Text("Account", style = MaterialTheme.typography.titleLarge)
    if (user != null) {
        Text(user.email ?: "Signed in")
        Text(if (usingAccount) "Account plan" else "Guest plan")
        OutlinedButton(onClick = switchPlan) { Text(if (usingAccount) "Open guest plan" else "Open account plan") }
        OutlinedButton(onClick = signOut) { Text("Sign out") }
    } else if (accountAvailable) {
        Text("Sign in to open your account plan. Your guest plan stays on this device.")
        OutlinedButton(onClick = signIn, enabled = !signingIn) { Text("Sign in with Google") }
    } else {
        Text("Guest mode · Study progress stays on this device.")
    }
    accountMessage?.let { Text(it, color = MaterialTheme.colorScheme.error) }
    Spacer(Modifier.size(8.dp))
}

internal fun LocalDate.studyDate(): String = format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM))

private fun Throwable.hasTimetableChange(): Boolean =
    this is TimetableChanged || cause?.takeIf { it !== this }?.hasTimetableChange() == true
