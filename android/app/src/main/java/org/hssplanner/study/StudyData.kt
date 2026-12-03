package org.hssplanner.study

import android.content.Context
import androidx.javascriptengine.JavaScriptSandbox
import kotlinx.coroutines.guava.await
import org.json.JSONArray
import org.json.JSONObject
import java.io.Closeable
import java.time.Instant
import java.time.LocalDate

internal data class StudySettings(
    val grade: String,
    val exam: LocalDate?,
    val minutes: Int,
    val examCycle: String = "custom",
    val secondLanguage: String = "Other language",
)

internal data class StudyExamPaper(val date: LocalDate, val title: String, val time: String)
internal data class StudyExamOption(
    val id: String,
    val title: String,
    val date: LocalDate,
    val begins: LocalDate,
    val term: Int,
    val papers: List<StudyExamPaper>,
)

internal data class StudyPlanChapter(val id: String, val name: String, val subject: String)

private fun JSONObject.toMap(): Map<String, Any?> = keys().asSequence().associateWith { get(it).toFirestoreValue() }

private fun Any.toFirestoreValue(): Any? = when (this) {
    JSONObject.NULL -> null
    is JSONObject -> toMap()
    is JSONArray -> List(length()) { get(it).toFirestoreValue() }
    else -> this
}

internal data class StudyProgress(
    val entryId: String,
    val phase: String,
    val result: String?,
    val updatedAt: String,
) {
    fun fields(): Map<String, String> = buildMap {
        put("entryId", entryId)
        put("phase", phase)
        result?.let { put("result", it) }
        put("updatedAt", updatedAt)
    }

    fun isNewerThan(previous: StudyProgress?): Boolean {
        if (previous == null) return true
        val time = Instant.parse(updatedAt).compareTo(Instant.parse(previous.updatedAt))
        if (time != 0) return time > 0
        val phases = listOf("ready", "learn", "practice", "review", "done")
        return phases.indexOf(phase) > phases.indexOf(previous.phase)
    }

    companion object {
        fun parse(data: Map<*, *>): StudyProgress? {
            val id = data["entryId"] as? String ?: return null
            if (!id.matches(Regex("[A-Za-z0-9_-]{1,120}"))) return null
            val phase = data["phase"] as? String ?: return null
            if (phase !in setOf("ready", "learn", "practice", "review", "done")) return null
            val updatedAt = data["updatedAt"] as? String ?: return null
            if (runCatching { Instant.parse(updatedAt) }.isFailure) return null
            val result = data["result"].takeIf { it == "got-it" || it == "review-again" } as? String
            return StudyProgress(id, phase, result, updatedAt)
        }
    }
}

internal data class StudyVideo(
    val id: String,
    val channel: String,
    val start: Int,
    val end: Int,
    val duration: Int,
) {
    val wholeVideo: Boolean get() = start == 0 && end == duration
}

internal data class StudyStep(
    val type: String,
    val title: String,
    val minutes: Int,
    val video: StudyVideo?,
    val body: String?,
    val question: String?,
    val answer: String?,
    val sourceUrl: String?,
    val answerKeyUrl: String?,
    val reference: String?,
    val marks: Int?,
)

internal data class StudySession(
    val entryId: String,
    val grade: String,
    val title: String,
    val mode: String,
    val minutes: Int,
    val steps: List<StudyStep>,
    val fallbackNote: String?,
    val sourceUrl: String?,
    val notesChapter: Int?,
)

internal data class StudySprintTopic(val title: String, val channel: String?, val window: String?)
internal data class StudySprintPart(val date: LocalDate, val minutes: Int, val topics: List<StudySprintTopic>)
internal data class StudySprint(
    val title: String?,
    val minutes: Int,
    val coveredChapters: Int,
    val totalChapters: Int,
    val coveredTopics: Int,
    val totalTopics: Int,
    val parts: List<StudySprintPart>,
)
internal data class StudyAgenda(val session: StudySession?, val sprint: StudySprint?)

private fun JSONObject.optionalText(key: String): String? =
    optString(key).takeUnless { isNull(key) || it.isBlank() }

private fun JSONObject.toSession(): StudySession {
    val steps = getJSONArray("steps")
    return StudySession(getString("entryId"), getString("grade"), getString("title"), getString("mode"), getInt("totalMinutes"),
        List(steps.length()) { index ->
            val step = steps.getJSONObject(index)
            val video = step.optJSONObject("video")?.let { data ->
                val id = data.getString("id")
                val start = data.getInt("startSeconds")
                val end = data.getInt("endSeconds")
                val duration = data.getInt("durationSeconds")
                require(id.matches(Regex("[A-Za-z0-9_-]{11}")) && start in 0 until end && end <= duration)
                StudyVideo(id, data.getString("channel"), start, end, duration)
            }
            StudyStep(step.getString("type"), step.getString("title"), step.getInt("minutes"),
                video, step.optionalText("body"), step.optionalText("question"),
                step.optionalText("answer"), step.optionalText("sourceUrl"), step.optionalText("answerKeyUrl"),
                step.optionalText("reference"), step.optInt("marks").takeIf { it > 0 })
        }, optionalText("fallbackNote"), optionalText("sourceUrl"), optInt("notesChapter").takeIf { it in 1..12 })
}

private fun JSONObject.toAgenda(): StudyAgenda {
    val sprint = optJSONObject("sprint")?.let { plan ->
        val parts = plan.getJSONArray("parts")
        StudySprint(plan.optionalText("title"), plan.getInt("totalMinutes"),
            plan.getInt("coveredChapters"), plan.getInt("totalChapters"),
            plan.getInt("coveredTopics"), plan.getInt("totalTopics"),
            List(parts.length()) { index ->
                val part = parts.getJSONObject(index)
                val units = part.getJSONArray("units")
                StudySprintPart(LocalDate.parse(part.getString("date")), part.getInt("minutes"), List(units.length()) { position ->
                    val unit = units.getJSONObject(position)
                    val steps = unit.getJSONArray("steps")
                    val video = (0 until steps.length()).firstNotNullOfOrNull { steps.getJSONObject(it).optJSONObject("video") }
                    val window = video?.let {
                        val start = it.getInt("startSeconds").studyTimestamp()
                        val end = it.getInt("endSeconds").studyTimestamp()
                        "$start to $end"
                    }
                    StudySprintTopic(unit.getString("title"), video?.optionalText("channel"), window)
                })
            })
    }
    return StudyAgenda(optJSONObject("session")?.toSession(), sprint)
}

internal class StudyStore(context: Context) {
    private val preferences = context.getSharedPreferences("study", Context.MODE_PRIVATE)

    fun settings(): StudySettings = StudySettings(
        preferences.getString("grade", "+1") ?: "+1",
        runCatching { LocalDate.parse(preferences.getString("exam", null)) }.getOrNull(),
        preferences.getInt("minutes", 30),
        preferences.getString("examCycle", "custom") ?: "custom",
        preferences.getString("secondLanguage", "Other language") ?: "Other language",
    )

    fun preferredAccountPlan(uid: String): Boolean? =
        if (preferences.contains("accountPlan.$uid")) preferences.getBoolean("accountPlan.$uid", false) else null

    fun chooseAccountPlan(uid: String, useAccount: Boolean) {
        preferences.edit().putBoolean("accountPlan.$uid", useAccount).apply()
    }

    fun save(settings: StudySettings) {
        preferences.edit().putString("grade", settings.grade).putString("exam", settings.exam?.toString())
            .putInt("minutes", settings.minutes).putString("examCycle", settings.examCycle)
            .putString("secondLanguage", settings.secondLanguage).apply()
    }

    fun progress(uid: String?): Map<String, StudyProgress> = readProgress("progress." + (uid ?: "guest"))

    fun pending(uid: String): Map<String, StudyProgress> = readProgress("pending.$uid")

    fun saveCheckpoint(uid: String?, progress: StudyProgress) {
        val edit = preferences.edit()
        writeProgress(edit, "progress." + (uid ?: "guest"), this.progress(uid) + (progress.entryId to progress))
        if (uid != null) writeProgress(edit, "pending.$uid", pending(uid) + (progress.entryId to progress))
        edit.apply()
    }

    fun acceptRemote(uid: String, updates: List<StudyProgress>) {
        val history = progress(uid).toMutableMap()
        for (update in updates) {
            if (update.isNewerThan(history[update.entryId])) history[update.entryId] = update
        }
        preferences.edit().also { writeProgress(it, "progress.$uid", history) }.apply()
    }

    fun acknowledge(uid: String, progress: StudyProgress) {
        val queued = pending(uid)
        if (queued[progress.entryId] != progress) return
        preferences.edit().also { writeProgress(it, "pending.$uid", queued - progress.entryId) }.apply()
    }

    private fun readProgress(key: String): Map<String, StudyProgress> {
        val json = JSONObject(preferences.getString(key, "{}") ?: "{}")
        return json.keys().asSequence().mapNotNull { id ->
            val record = json.optJSONObject(id) ?: return@mapNotNull null
            StudyProgress.parse(record.keys().asSequence().associateWith { record.opt(it) })
        }.associateBy { it.entryId }
    }

    private fun writeProgress(
        edit: android.content.SharedPreferences.Editor,
        key: String,
        records: Map<String, StudyProgress>,
    ) {
        val json = JSONObject()
        records.forEach { (id, record) -> json.put(id, JSONObject(record.fields())) }
        edit.putString(key, json.toString())
    }
}

internal class StudyEngine(private val context: Context) : Closeable {
    private var sandbox: JavaScriptSandbox? = null
    private var isolate: androidx.javascriptengine.JavaScriptIsolate? = null
    private val mutex = kotlinx.coroutines.sync.Mutex()

    suspend fun planChapters(grade: String, term: Int): List<StudyPlanChapter> {
        val request = JSONObject().put("grade", grade).put("term", term)
        val result = JSONArray(evaluatePlanner("chapters", request))
        return List(result.length()) { index ->
            val item = result.getJSONObject(index)
            StudyPlanChapter(item.getString("id"), item.getString("name"), item.getString("subject"))
        }
    }

    suspend fun buildPlan(
        settings: StudySettings,
        start: LocalDate,
        term: Int,
        chapterIds: Set<String>,
    ): Map<String, Any?> {
        val request = JSONObject().put("grade", settings.grade).put("term", term)
            .put("startDate", start.toString()).put("deadlineDate", requireNotNull(settings.exam).toString())
            .put("examCycle", settings.examCycle).put("secondLanguage", settings.secondLanguage)
            .put("dailyMinutes", settings.minutes).put("chapterIds", JSONArray(chapterIds.toList()))
        return JSONObject(evaluatePlanner("build", request)).toMap()
    }

    private suspend fun evaluatePlanner(method: String, request: JSONObject): String {
        mutex.lock()
        try {
            val evaluator = isolate ?: start()
            return evaluator.evaluateJavaScriptAsync(
                "JSON.stringify(nativePlanner.$method(JSON.parse(${JSONObject.quote(request.toString())})))"
            ).await()
        } finally {
            mutex.unlock()
        }
    }

    suspend fun exams(grade: String, secondLanguage: String, today: LocalDate): List<StudyExamOption> {
        mutex.lock()
        try {
            val evaluator = isolate ?: start()
            val args = JSONObject().put("grade", grade).put("secondLanguage", secondLanguage)
                .put("startDate", today.toString()).put("stream", "cs")
            val result = evaluator.evaluateJavaScriptAsync(
                "JSON.stringify(getSetupExamOptions(JSON.parse(${JSONObject.quote(args.toString())})))"
            ).await()
            val options = JSONArray(result)
            return List(options.length()) { index ->
                val option = options.getJSONObject(index)
                val papers = option.getJSONArray("papers")
                val parsedPapers = List(papers.length()) { paperIndex ->
                    val paper = papers.getJSONObject(paperIndex)
                    val date = LocalDate.parse(paper.getString("date"))
                    StudyExamPaper(date, paper.getString("paperTitle"), paper.getString("time"))
                }
                StudyExamOption(option.getString("id"), option.getString("shortName"),
                    LocalDate.parse(option.getString("date")), LocalDate.parse(option.getString("startDate")),
                    option.getInt("defaultTerm"), parsedPapers)
            }
        } finally {
            mutex.unlock()
        }
    }

    suspend fun computerScienceDate(grade: String, cycle: String): LocalDate? {
        if (cycle == "custom") return null
        mutex.lock()
        try {
            val evaluator = isolate ?: start()
            val args = JSONObject().put("grade", grade).put("examCycle", cycle).put("stream", "cs")
            val result = evaluator.evaluateJavaScriptAsync("""
                (() => {
                    const papers = getOfficialExamSchedule(JSON.parse(${JSONObject.quote(args.toString())}));
                    return papers.find(paper => !paper.isTentativeSubjectOrder &&
                        paper.subjects.includes('Computer Science'))?.date ?? '';
                })()
            """.trimIndent()).await()
            return result.takeIf { it.isNotBlank() }?.let(LocalDate::parse)
        } finally {
            mutex.unlock()
        }
    }

    suspend fun agenda(
        settings: StudySettings,
        today: LocalDate,
        daysToExam: Int,
        completed: Set<String>,
        completedBeforeToday: Set<String>,
        weak: Set<String>,
        tasks: JSONArray?,
        sprintDays: Map<LocalDate, Int>,
        sprintTerm: Int?,
        sprintTaskIds: Set<String>?,
        offline: Boolean,
        useFullBudget: Boolean,
        allowFutureStart: Boolean,
    ): StudyAgenda {
        mutex.lock()
        try {
            val evaluator = isolate ?: start()
            val args = JSONObject()
                .put("grade", settings.grade)
                .put("daysToExam", daysToExam)
                .put("availableMinutes", settings.minutes)
                .put("completedEntryIds", JSONArray(completed.toList()))
                .put("completedBeforeToday", JSONArray(completedBeforeToday.toList()))
                .put("weakEntryIds", JSONArray(weak.toList()))
                .put("days", JSONArray(sprintDays.map { (date, minutes) ->
                    JSONObject().put("date", date.toString()).put("minutes", minutes)
                }))
                .put("today", today.toString())
                .put("offline", offline).put("useFullBudget", useFullBudget).put("allowFutureStart", allowFutureStart)
            if (tasks != null) args.put("tasks", tasks)
            if (sprintTerm != null) args.put("term", sprintTerm)
            if (sprintTaskIds != null) args.put("taskIds", JSONArray(sprintTaskIds.toList()))
            val result = evaluator.evaluateJavaScriptAsync("""
                (() => {
                    const options = {...JSON.parse(${JSONObject.quote(args.toString())}), catalog: studyCatalog};
                    const sprint = selectCsExamSprint({
                        ...options, completedEntryIds: options.completedBeforeToday
                    });
                    const active = sprint?.parts.find(part => part.date === options.today)?.units
                        .find(unit => !options.completedEntryIds.includes(unit.entryId));
                    const session = sprint
                        ? active && {...active, totalMinutes: active.minutes, mode: sprint.mode}
                        : selectCsStudySession(options);
                    const entry = studyCatalog.entries.find(item => item.id === session?.entryId);
                    return JSON.stringify({
                        sprint, session: session && {
                            ...session, grade: entry?.grade, fallbackNote: entry?.note?.body, sourceUrl: entry?.sourceUrl,
                            notesChapter: entry?.grade === '+2' ? entry.chapterNumber : undefined
                        }
                    });
                })()
            """.trimIndent()).await()
            return JSONObject(result).toAgenda()
        } finally {
            mutex.unlock()
        }
    }

    @Suppress("DEPRECATION")
    private suspend fun start(): androidx.javascriptengine.JavaScriptIsolate {
        check(JavaScriptSandbox.isSupported()) { "Update Android System WebView to use guided study." }
        val engine = context.assets.open("cs-study.js").bufferedReader().use { it.readText() }
        val timetable = context.assets.open("exam-timetable.js").bufferedReader().use { it.readText() }
        val catalog = context.assets.open("cs-study-catalog.json").bufferedReader().use { it.readText() }
        val connected = JavaScriptSandbox.createConnectedInstanceAsync(context).await()
        try {
            val evaluator = connected.createIsolate()
            evaluator.evaluateJavaScriptAsync(engine + "\n" + timetable + "\nconst studyCatalog = JSON.parse(" +
                JSONObject.quote(catalog) + ");\n'ok';").await()
            context.assets.open("planner-runtime.js").bufferedReader().use { reader ->
                evaluator.evaluateJavaScriptAsync(reader.readText() + "\n'ok';").await()
            }
            sandbox = connected
            isolate = evaluator
            return evaluator
        } catch (error: Throwable) {
            connected.close()
            throw error
        }
    }

    override fun close() {
        isolate?.close()
        sandbox?.close()
        isolate = null
        sandbox = null
    }
}
