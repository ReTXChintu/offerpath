package app;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import lab.*;

class Checks {
    private static <T> T bean(Class<T> type) {
        var app = Spring.start(App.class);
        if (app.context.getBeanNamesForType(type).length == 0)
            throw Expect.fail("The application starts, but it has no bean of the type " + type.getSimpleName() + ".");
        return app.bean(type);
    }

    @Check("The application starts with all of the beans")
    void starts() {
        bean(ReminderService.class);
        bean(AuditService.class);
        bean(SmtpMailer.class);
        bean(LogMailer.class);
        bean(Clock.class);
    }

    @Check("Whoever asks for a Mailer gets the SmtpMailer")
    void primary() {
        bean(ReminderService.class);
        Mailer mailer = bean(Mailer.class);
        Expect.that(mailer instanceof SmtpMailer, "The default Mailer is a " + mailer.getClass().getSimpleName() + ".");
        Expect.contains(bean(ReminderService.class).remind("asha@example.com"), "smtp to asha@example.com", "what remind sends");
    }

    @Check("AuditService writes with the LogMailer")
    void qualifier() {
        Expect.equal("log for audit: login", bean(AuditService.class).record("login"), "record(\"login\")");
    }

    @Check("A unit test can pass its own mailer and clock with plain new")
    void testable() throws Exception {
        java.lang.reflect.Constructor<ReminderService> c;
        try {
            c = ReminderService.class.getDeclaredConstructor(Mailer.class, Clock.class);
        } catch (NoSuchMethodException e) {
            throw Expect.fail("ReminderService has no constructor (Mailer mailer, Clock clock).");
        }
        c.setAccessible(true);
        Mailer fake = (to, text) -> to + " | " + text;
        Clock fixed = Clock.fixed(Instant.parse("2026-03-10T09:00:00Z"), ZoneOffset.UTC);
        Expect.equal("asha | Interview on 2026-03-11", c.newInstance(fake, fixed).remind("asha"), "remind with a fake mailer on 10 March 2026");
    }
}
