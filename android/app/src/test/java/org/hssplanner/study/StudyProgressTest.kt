package org.hssplanner.study

import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class StudyProgressTest {
    private val checkpoint = StudyProgress("plus-one-example", "practice", null, "2026-11-29T10:05:00.000Z")

    @Test
    fun ignoresRetriesAndPrefersLaterCheckpointAtSameTime() {
        assertFalse(checkpoint.isNewerThan(checkpoint))
        assertTrue(checkpoint.copy(phase = "review").isNewerThan(checkpoint))
    }

    @Test
    fun acceptsIntentionalRetryWithNewerTimestamp() {
        assertTrue(checkpoint.copy(phase = "ready", result = "review-again", updatedAt = "2026-11-29T10:05:01.000Z")
            .isNewerThan(checkpoint.copy(phase = "review")))
    }

    @Test
    fun rejectsMalformedRemoteCheckpoint() {
        assertNull(StudyProgress.parse(checkpoint.fields() + ("updatedAt" to "yesterday")))
        assertNull(StudyProgress.parse(checkpoint.fields() + ("entryId" to "invalid/id")))
    }
}
