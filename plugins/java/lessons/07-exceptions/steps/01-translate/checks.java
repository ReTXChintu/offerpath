import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.Optional;
import lab.*;

class Checks {
    private static ResumeStore failing(Exception e) {
        return new ResumeStore(path -> {
            if (e instanceof IOException io) throw io;
            throw (RuntimeException) e;
        });
    }

    @Check("A resume that is there")
    void there() {
        Expect.equal(Optional.of("text of resumes/7.txt"), new ResumeStore(path -> "text of " + path).load(7), "load(7)");
    }

    @Check("No such file: an empty Optional, not null")
    void missing() {
        Expect.equal(Optional.empty(), failing(new FileNotFoundException("resumes/7.txt")).load(7), "load(7) without a file");
    }

    @Check("ResumeException is unchecked")
    void unchecked() {
        Expect.that(RuntimeException.class.isAssignableFrom(ResumeException.class),
                "ResumeException is a checked exception now: every caller would have to declare it. Which class should it extend?");
    }

    @Check("Other trouble: a ResumeException with the message and the cause")
    void translated() {
        IOException disk = new IOException("disk failure");
        Throwable e = Expect.throwsA(ResumeException.class, () -> failing(disk).load(7), "load(7) with a broken disk");
        Expect.equal("Can't load resume 7", e.getMessage(), "the message");
        Expect.that(e.getCause() == disk, "The cause should be the IOException from the source, so its stack trace isn't lost. It is: " + e.getCause());
    }

    @Check("A bug passes through untouched")
    void bug() {
        NullPointerException npe = new NullPointerException("a bug in the source");
        Throwable e = Expect.throwsA(NullPointerException.class, () -> failing(npe).load(7), "load(7) with a bug in the source");
        Expect.that(e == npe, "It should be the same exception object.");
    }
}
