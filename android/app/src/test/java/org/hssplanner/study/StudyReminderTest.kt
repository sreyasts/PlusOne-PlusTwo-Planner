package org.hssplanner.study

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.DayOfWeek
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime

class StudyReminderTest {
    private val monday = ZonedDateTime.of(2026, 11, 30, 17, 0, 0, 0, ZoneId.of("Asia/Kolkata"))
    private val settings = ReminderSettings(true, LocalTime.of(18, 0), setOf(DayOfWeek.MONDAY))

    @Test
    fun schedulesTodayBeforeSelectedTime() {
        assertEquals(monday.plusHours(1), settings.next(monday))
    }

    @Test
    fun skipsUnselectedDaysAndAvoidsSecondDelivery() {
        assertEquals(monday.plusDays(7).plusHours(1), settings.next(monday.plusHours(1)))
    }

    @Test
    fun disablesSchedulingWhenPaused() {
        assertNull(settings.copy(enabled = false).next(monday))
        assertNull(settings.copy(days = emptySet()).next(monday))
    }
}
