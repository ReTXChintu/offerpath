import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.NoSuchElementException;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class ReminderServiceTest {
    private static final LocalDate TODAY = LocalDate.of(2026, 3, 10);

    private final JobRepository repository = mock(JobRepository.class);
    private final Mailer mailer = mock(Mailer.class);
    private final Clock clock = Clock.fixed(TODAY.atTime(9, 0).toInstant(ZoneOffset.UTC), ZoneOffset.UTC);
    private final ReminderService service = new ReminderService(repository, mailer, clock);

    @Test
    void remindsOfAnOpenJob() {
        when(repository.find(7)).thenReturn(Optional.of(new Job(7, "Java Developer", "asha@example.com", false, null)));

        assertTrue(service.remind(7));
    }

    // TODO: the other cases, and what must (not) have been called
}
