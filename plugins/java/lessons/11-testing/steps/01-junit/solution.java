import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class LeaveTest {
    private static final LocalDate MONDAY = LocalDate.parse("2026-01-05");
    private static final LocalDate TUESDAY = LocalDate.parse("2026-01-06");

    @ParameterizedTest
    @CsvSource({
        "2026-01-05, 2026-01-05, 1", // one day
        "2026-01-05, 2026-01-09, 5", // Monday to Friday
        "2026-01-05, 2026-01-11, 5", // a whole week
        "2026-01-10, 2026-01-10, 0", // a Saturday
        "2026-01-11, 2026-01-11, 0", // a Sunday
        "2026-01-09, 2026-01-12, 2" // over a weekend
    })
    void countsWorkingDays(LocalDate from, LocalDate to, int expected) {
        assertEquals(expected, Leave.workingDays(from, to));
    }

    @Test
    void refusesDatesInTheWrongOrder() {
        assertThrows(IllegalArgumentException.class, () -> Leave.workingDays(TUESDAY, MONDAY));
    }

    @Test
    void allowsALeaveOfExactlyTheDaysLeft() {
        assertTrue(Leave.allowed(3, MONDAY, TUESDAY));
        assertTrue(Leave.allowed(2, MONDAY, TUESDAY));
        assertFalse(Leave.allowed(1, MONDAY, TUESDAY));
    }
}
