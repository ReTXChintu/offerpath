import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class LeaveTest {

    @Test
    void aWholeWeekHasFiveWorkingDays() {
        assertEquals(5, Leave.workingDays(LocalDate.parse("2026-01-05"), LocalDate.parse("2026-01-11")));
    }

    // TODO: a single day, Saturday, Sunday, the wrong order, allowed(...)
}
