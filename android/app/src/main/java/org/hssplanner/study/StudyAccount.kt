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
import kotlinx.coroutines.tasks.await
import org.json.JSONArray
import org.json.JSONObject
import java.io.Closeable
import java.time.LocalDate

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

internal class StudyAccount private constructor(
    private val auth: FirebaseAuth,
    private val firestore: FirebaseFirestore,
    private val clientId: String,
) {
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
        val registration = firestore.collection("users").document(uid).addSnapshotListener { snapshot, error ->
            if (error == null) onData(snapshot?.data)
        }
        return Closeable { registration.remove() }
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
