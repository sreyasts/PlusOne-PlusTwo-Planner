package org.hssplanner.study

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class StudyRecoveryTest {
    private val state = mapOf(
        "ownerUid" to "student",
        "grade" to "+2",
        "stream" to "cs",
        "deadlineDate" to "2026-12-17",
        "plan" to listOf(mapOf("tasks" to listOf(mapOf("completed" to true), mapOf("isRevision" to true)))),
    )

    @Test
    fun previewsTheSameAccountAndCountsRealStudyTasks() {
        val preview = requireNotNull(parseRecovery(mapOf("state" to state, "resetAt" to "2026-11-30T12:00:00Z"), "student"))
        assertEquals(1, preview.totalCount)
        assertEquals(1, preview.completedCount)
        assertEquals("Plus Two · Computer Science · target 2026-12-17 · 1 completed tasks · saved 2026-11-30", preview.description)
    }

    @Test
    fun refusesAnotherAccountsArchiveEvenWhenOuterOwnerMatches() {
        assertNull(parseRecovery(mapOf("state" to state, "ownerUid" to "other"), "other"))
    }

    @Test
    fun refusesEmptyTimetables() {
        assertNull(parseRecovery(mapOf("state" to (state + ("plan" to emptyList<Map<String, Any>>()))), "student"))
    }
}
