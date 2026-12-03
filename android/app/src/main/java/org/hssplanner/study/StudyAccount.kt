package org.hssplanner.study

import android.content.Context
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.MetadataChanges
import com.google.firebase.firestore.Source
import kotlinx.coroutines.tasks.await
import org.json.JSONArray
import org.json.JSONObject
import java.io.Closeable
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

internal data class CloudPlan(
    val grade: String,
    val exam: LocalDate,
    val tasksToday: JSONArray,
    val upcomingTasks: JSONArray,
    val minutes: Int,
    val sprintDays: Map<LocalDate, Int>,
    val sprintTerm: Int,
    val examCycle: String,
    val secondLanguage: String,
    val sprintTaskIds: Set<String>?,
)

internal data class AccountRecovery(
    val state: Map<String, Any?>,
    val savedAt: String?,
) {
    val completedCount: Int get() = taskRows().count { it["completed"] == true }
    val totalCount: Int get() = taskRows().count { it["isRevision"] != true && it["isExamEveTask"] != true }
    val description: String get() {
        val grade = when (state["grade"]) {
            "+1" -> "Plus One"
            "+2" -> "Plus Two"
            else -> "Combined grades"
        }
        val stream = when (state["stream"]) {
            "cs" -> "Computer Science"
            "bio" -> "Biology"
            "commerce" -> "Commerce"
            "humanities" -> "Humanities"
            else -> "Study plan"
        }
        return listOfNotNull(grade, stream, state["deadlineDate"]?.let { "target $it" },
            "$completedCount completed tasks", savedAt?.take(10)?.let { "saved $it" }).joinToString(" · ")
    }

    private fun taskRows() = (state["plan"] as? List<*>).orEmpty()
        .filterIsInstance<Map<*, *>>()
        .flatMap { (it["tasks"] as? List<*>).orEmpty().filterIsInstance<Map<*, *>>() }
}

internal data class RecoveryPreview(val current: Map<String, Any>?, val archive: Map<String, Any>, val recovery: AccountRecovery)

internal class TimetableChanged : IllegalStateException("The saved timetable changed. Open the preview again.")

internal class StudyAccount private constructor(
    private val auth: FirebaseAuth,
    private val firestore: FirebaseFirestore,
    private val clientId: String,
) {
    private val sessionId = "android-" + UUID.randomUUID()
    fun observeUser(onUser: (FirebaseUser?) -> Unit): Closeable {
        val listener = FirebaseAuth.AuthStateListener { onUser(it.currentUser) }
        auth.addAuthStateListener(listener)
        return Closeable { auth.removeAuthStateListener(listener) }
    }

    suspend fun signIn(context: Context): Boolean {
        val request = GetCredentialRequest.Builder()
            .addCredentialOption(GetSignInWithGoogleOption.Builder(clientId).build())
            .build()
        val credential = try {
            CredentialManager.create(context).getCredential(context, request).credential
        } catch (_: NoCredentialException) {
            return false
        }
        require(credential is CustomCredential &&
            credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL)
        val token = GoogleIdTokenCredential.createFrom(credential.data).idToken
        auth.signInWithCredential(GoogleAuthProvider.getCredential(token, null)).await()
        return true
    }

    suspend fun signOut(context: Context) {
        auth.signOut()
        CredentialManager.create(context).clearCredentialState(ClearCredentialStateRequest())
    }

    fun observeProgress(
        uid: String,
        onRecords: (List<StudyProgress>) -> Unit,
    ): Closeable {
        val registration = firestore.collection("users").document(uid).collection("csStudyProgress")
            .addSnapshotListener { snapshot, _ ->
                if (snapshot != null) onRecords(snapshot.documents.mapNotNull { document ->
                    document.data?.let(StudyProgress::parse)?.takeIf { it.entryId == document.id }
                })
            }
        return Closeable { registration.remove() }
    }

    fun observePlan(uid: String, onData: (Map<String, Any>?) -> Unit): Closeable {
        val registration = firestore.collection("users").document(uid).addSnapshotListener(MetadataChanges.INCLUDE) { snapshot, error ->
            if (error == null && snapshot != null && (snapshot.exists() || !snapshot.metadata.isFromCache)) {
                onData(snapshot.data)
            }
        }
        return Closeable { registration.remove() }
    }

    suspend fun recovery(uid: String): RecoveryPreview? {
        requireOwner(uid)
        val current = firestore.collection("users").document(uid).get(Source.SERVER).await().data
        val archive = firestore.collection("user_archives").document(uid).get(Source.SERVER).await().data ?: return null
        requireOwner(uid)
        val recovery = parseRecovery(archive, uid) ?: return null
        return RecoveryPreview(current, archive, recovery)
    }

    suspend fun createPlan(uid: String, expected: Map<String, Any>?, plan: Map<String, Any?>) {
        updatePlan(uid, expected, plan)
    }

    suspend fun restorePlan(uid: String, preview: RecoveryPreview) {
        updatePlan(uid, preview.current, preview.recovery.state, expectedArchive = preview.archive)
    }

    private suspend fun updatePlan(
        uid: String,
        expected: Map<String, Any>?,
        state: Map<String, Any?>,
        expectedArchive: Map<String, Any>? = null,
    ) {
        requireOwner(uid)
        val accountRef = firestore.collection("users").document(uid)
        val archiveRef = firestore.collection("user_archives").document(uid)
        val previousRef = accountRef.collection("archives").document("android-previous-plan")
        val user = requireNotNull(auth.currentUser)
        val now = checkpointDate.format(Instant.now())
        firestore.runTransaction { transaction ->
            requireOwner(uid)
            val current = transaction.get(accountRef).data
            if (current != expected) throw TimetableChanged()
            if (expectedArchive != null && transaction.get(archiveRef).data != expectedArchive) throw TimetableChanged()
            val payload = state.toMutableMap().apply {
                this["uid"] = uid
                this["ownerUid"] = uid
                this["createdAt"] = now
                this["lastModified"] = now
                this["lastSynced"] = now
                this["clientSessionId"] = sessionId
                this["displayName"] = user.displayName?.take(150) ?: "Student"
                this["userEmail"] = user.email
                for (field in listOf("uid", "ownerUid", "createdAt")) {
                    if (current?.containsKey(field) == true) this[field] = current[field]
                }
            }
            if (current != null && (current["plan"] as? List<*>)?.isNotEmpty() == true) {
                val archive = AccountRecovery(current, now)
                val metadata = mapOf("ownerUid" to uid, "state" to current, "resetAt" to now,
                    "grade" to current["grade"], "stream" to current["stream"],
                    "completedCount" to archive.completedCount, "totalCount" to archive.totalCount)
                transaction.set(if (expectedArchive == null) archiveRef else previousRef, metadata)
            }
            transaction.set(accountRef, payload)
        }.await()
    }

    private fun requireOwner(uid: String) {
        check(auth.currentUser?.uid == uid) { "Sign in again to access this account plan." }
    }

    suspend fun save(uid: String, checkpoint: StudyProgress): StudyProgress {
        val document = firestore.collection("users").document(uid)
            .collection("csStudyProgress").document(checkpoint.entryId)
        return firestore.runTransaction { transaction ->
            val current = transaction.get(document).data?.let(StudyProgress::parse)
            if (current != null && !checkpoint.isNewerThan(current)) return@runTransaction current
            transaction.set(document, checkpoint.fields())
            checkpoint
        }.await()
    }

    companion object {
        fun connect(context: Context): StudyAccount? {
            val appId = context.getString(R.string.native_firebase_app_id)
            val apiKey = context.getString(R.string.native_firebase_api_key)
            val clientId = context.getString(R.string.native_google_client_id)
            if (appId.isBlank() || apiKey.isBlank() || clientId.isBlank()) return null
            val options = FirebaseOptions.Builder()
                .setApplicationId(appId)
                .setApiKey(apiKey)
                .setProjectId(context.getString(R.string.native_firebase_project))
                .build()
            val app = FirebaseApp.getApps(context).firstOrNull { it.name == "study" }
                ?: FirebaseApp.initializeApp(context, options, "study")
            return StudyAccount(FirebaseAuth.getInstance(app), FirebaseFirestore.getInstance(app), clientId)
        }
    }
}

internal fun parseRecovery(archive: Map<String, Any>, uid: String): AccountRecovery? {
    val state = (archive["state"] as? Map<*, *>)?.entries
        ?.mapNotNull { (key, value) -> (key as? String)?.let { it to value } }
        ?.toMap() ?: return null
    val identities = listOfNotNull(archive["ownerUid"], state["ownerUid"], state["uid"])
    if (identities.any { it != uid } || (state["plan"] as? List<*>)?.isNotEmpty() != true) return null
    if (state["grade"] !in setOf("+1", "+2", "dual") || state["stream"] !is String) return null
    return AccountRecovery(state, (archive["resetAt"] ?: state["lastModified"]) as? String)
}

internal fun parseCloudPlan(data: Map<String, Any>?, today: LocalDate, computerScienceDate: LocalDate? = null): CloudPlan? {
    if (data == null || data["stream"] != "cs" || data["improvementOnly"] == true) return null
    val grade = data["grade"]?.toString() ?: "+2"
    if (grade !in setOf("+1", "+2", "dual")) return null
    val exam = runCatching { LocalDate.parse(data["deadlineDate"] as? String) }.getOrNull() ?: return null
    val days = data["plan"] as? List<*> ?: return null
    val targetTerm = (data["targetTerm"] as? Number)?.toInt() ?: 3
    val tasksToday = JSONArray()
    val upcomingTasks = JSONArray()
    val sprintDays = mutableMapOf<LocalDate, Int>()
    var minutes = 0
    val sprintDeadline = computerScienceDate ?: exam
    val scoped = data["studyChapterIds"] is List<*>
    val sprintTaskIds = mutableSetOf<String>()
    for (day in days) {
        val row = day as? Map<*, *> ?: continue
        val date = (row["date"] as? String)?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: continue
        val tasks = row["tasks"] as? List<*> ?: continue
        for (task in tasks.filterIsInstance<Map<*, *>>()) {
            val duration = (task["estimatedMinutes"] as? Number)?.toInt() ?: 0
            if (date == today) minutes = maxOf(minutes, duration)
            if (task["subject"] != "Computer Science" || (grade != "dual" && task["grade"] != grade)) continue
            if (task["isImprovement"] == true || task["isRevision"] == true || task["isExamEveTask"] == true) continue
            if (date == today) {
                tasksToday.put(JSONObject(task.filterKeys { it in cloudTaskFields }))
            } else if (date > today && date <= sprintDeadline && task["completed"] != true) {
                upcomingTasks.put(JSONObject(task.filterKeys { it in cloudTaskFields }))
            }
            (task["id"] as? String)?.let(sprintTaskIds::add)
            if (date in today..sprintDeadline && duration > 0 && row["isRestDay"] != true && task["completed"] != true) {
                sprintDays.merge(date, duration, Int::plus)
            }
        }
    }
    return CloudPlan(
        grade, exam, tasksToday, upcomingTasks, minutes, sprintDays, targetTerm.takeIf { it in 1..3 } ?: 3,
        data["examCycle"] as? String ?: "custom", data["secondLanguage"] as? String ?: "Other language",
        sprintTaskIds.takeIf { scoped },
    )
}

private val cloudTaskFields = setOf("id", "grade", "subject", "chapNumber", "completed", "estimatedMinutes", "isImprovement", "isRevision", "isExamEveTask")
