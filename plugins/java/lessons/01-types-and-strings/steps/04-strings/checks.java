import java.util.Collections;
import java.util.List;
import lab.*;

class Checks {
    @Check("slug: lower case with hyphens")
    void slug() {
        Expect.equal("java-developer", Text.slug("Java Developer"), "slug(\"Java Developer\")");
    }

    @Check("slug: a run of other characters is one hyphen, none at the ends")
    void runs() {
        Expect.equal("senior-java-developer-remote", Text.slug("  Senior Java Developer (Remote) "), "slug of a messy title");
        Expect.equal("c-net-5-years", Text.slug("C#/.NET -- 5+ years!"), "slug(\"C#/.NET -- 5+ years!\")");
        Expect.equal("", Text.slug(" ?! "), "slug(\" ?! \")");
    }

    @Check("report: numbered lines, each ended by a newline")
    void report() {
        Expect.equal("1. first\n2. second\n", Text.report(List.of("first", "second")), "report of two lines");
        Expect.equal("", Text.report(List.of()), "report of no lines");
    }

    @Check("report: 10,000 lines without copying the text again for each line")
    void big() {
        var threads = (com.sun.management.ThreadMXBean) java.lang.management.ManagementFactory.getThreadMXBean();
        List<String> lines = Collections.nCopies(10_000, "Applied to a company in Ahmedabad");
        long before = threads.getCurrentThreadAllocatedBytes();
        String text = Text.report(lines);
        long mb = (threads.getCurrentThreadAllocatedBytes() - before) / 1_000_000;
        Expect.that(text.endsWith("10000. Applied to a company in Ahmedabad\n"), "The last line should be number 10000.");
        Expect.that(mb < 60, "The text is 0.4 MB, but building it used " + mb
                + " MB of memory: each round of the loop copied everything written so far into a new string.");
    }
}
