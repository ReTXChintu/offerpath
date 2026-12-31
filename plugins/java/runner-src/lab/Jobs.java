package lab;

import java.io.IOException;
import java.lang.classfile.ClassFile;
import java.lang.management.ManagementFactory;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** One job: compile, run the hidden checks (or the learner's own tests and the planted bugs), clean up. */
final class Jobs {
    private Jobs() {}

    record Mutant(String id, String message, Map<String, String> sources) {}

    /**
     * main: the learner's file. given: code compiled with it. checks: Checks.java, or null for a test-writing step.
     * spring: null for plain Java, else the parts of Spring Boot this step has ("web", "jpa", "security", "actuator").
     */
    record Job(
            String id,
            String action,
            String main,
            Map<String, String> given,
            String checks,
            Map<String, String> resources,
            List<String> spring,
            List<Mutant> mutants,
            int checkMs) {}

    /** Set when a thread of the learner's can't be stopped, or memory ran out: the runner ends and a new one starts. */
    static volatile boolean poisoned;

    /** Threads left behind for good (a deadlock on `synchronized` can't be interrupted): harmless, but not without end. */
    private static int leaked;

    static Map<String, Object> run(Job job) {
        Out.clear();
        Path folder = null;
        try {
            Compiler.Result built = compile(job, job.given());
            if (!built.ok()) return notCompiled(built);
            if (job.spring() != null) folder = Files.createTempDirectory("app");
            Features.set(job.spring());
            Map<String, Object> r = new LinkedHashMap<>();
            if (job.checks() == null) tests(job, built, folder, r);
            else r.put("checks", checks(job, load(built, job, folder)));
            r.put("warnings", built.warnings());
            r.put("output", clean(Out.all()));
            return r;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        } finally {
            Features.set(null);
            delete(folder);
        }
    }

    private static Compiler.Result compile(Job job, Map<String, String> given) {
        Map<String, String> sources = new LinkedHashMap<>();
        sources.put(Describe.MAIN, job.main());
        sources.putAll(given);
        if (job.checks() != null) sources.put("Checks.java", job.checks());
        return Compiler.compile(sources, job.spring() != null);
    }

    private static Map<String, Object> notCompiled(Compiler.Result built) {
        return Map.of("compileErrors", built.errors(), "warnings", built.warnings(), "output", "");
    }

    /** The job's classes behind the guard; a Spring job's also as files. */
    private static LabLoader load(Compiler.Result built, Job job, Path folder) throws IOException {
        Map<String, byte[]> classes = Rewriter.all(built.classes(), Jobs.class.getClassLoader());
        if (folder != null) {
            for (var e : classes.entrySet()) {
                Path f = folder.resolve(e.getKey().replace('.', '/') + ".class");
                Files.createDirectories(f.getParent());
                Files.write(f, e.getValue());
            }
            for (var e : job.resources().entrySet()) Files.writeString(folder.resolve(e.getKey()), e.getValue());
        }
        return new LabLoader(classes, folder);
    }

    // ---------------- hidden checks ----------------

    private static List<Map<String, Object>> checks(Job job, LabLoader loader) {
        List<Map<String, Object>> lines = new ArrayList<>();
        String type = loader.classesNamed("Checks");
        try {
            Class<?> checks = Class.forName(type, false, loader);
            List<Method> methods = inOrder(checks, loader);
            Object[] instance = new Object[1];
            for (Method m : methods) {
                String label = m.getAnnotation(Check.class).value();
                if (poisoned) {
                    lines.add(line(label, false, "Not run: an earlier check got stuck."));
                    continue;
                }
                Throwable t = limited(loader, job.checkMs(), () -> {
                    if (instance[0] == null) {
                        var c = checks.getDeclaredConstructor();
                        c.setAccessible(true);
                        instance[0] = c.newInstance();
                    }
                    m.setAccessible(true);
                    m.invoke(instance[0]);
                });
                lines.add(outcome(label, t, job.checkMs()));
            }
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException(e);
        } finally {
            finish(loader);
        }
        return lines;
    }

    /** Without the folders of this computer: "defined in file [app/LogMailer.class]". */
    private static String clean(String text) {
        if (text == null) return null;
        String home = System.getProperty("user.dir");
        return text.replaceAll("[^\\[\"']*[\\\\/]app\\d{6,}[\\\\/]", "").replace(home, "").replace(home.replace("\\", "\\\\"), "");
    }

    private static Map<String, Object> line(String name, boolean ok, String message) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", name);
        m.put("ok", ok);
        if (message != null) m.put("message", clean(message));
        return m;
    }

    private static Map<String, Object> outcome(String label, Throwable t, int limitMs) {
        if (t == null) return line(label, true, null);
        if (t instanceof TimeUp up) {
            Map<String, Object> m = line(label, false, up.getMessage());
            m.put("stopped", true);
            return m;
        }
        if (t instanceof CheckFailed f) {
            Map<String, Object> m = line(label, false, f.getMessage());
            if (f.expected != null) m.put("expected", clean(f.expected));
            if (f.got != null) m.put("got", clean(f.got));
            return m;
        }
        if (t instanceof Guard.ExitCalled) return line(label, false, t.getMessage() + Describe.where(t));
        String start = Spring.failure(t);
        if (start != null) return line(label, false, start);
        return line(label, false, "Your code threw an exception: " + Describe.full(t));
    }

    /** The check methods in the order they are written (reflection promises no order). */
    private static List<Method> inOrder(Class<?> checks, LabLoader loader) {
        List<String> names = ClassFile.of().parse(loader.bytes(checks.getName())).methods().stream()
                .map(m -> m.methodName().stringValue())
                .toList();
        List<Method> found = new ArrayList<>();
        for (Method m : checks.getDeclaredMethods()) if (m.isAnnotationPresent(Check.class)) found.add(m);
        found.sort(java.util.Comparator.comparingInt(m -> names.indexOf(m.getName())));
        return found;
    }

    // ---------------- the learner's own tests ----------------

    private static void tests(Job job, Compiler.Result built, Path folder, Map<String, Object> r) throws IOException {
        List<Tests.Outcome> main = runTests(job, built, folder).stream()
                .map(t -> new Tests.Outcome(t.name(), t.ok(), clean(t.message())))
                .toList();
        r.put("tests", main);
        boolean fine = !main.isEmpty() && main.stream().allMatch(Tests.Outcome::ok);
        List<Map<String, Object>> mutants = new ArrayList<>();
        for (Mutant m : job.mutants()) {
            if (!fine || poisoned) break;
            Compiler.Result with = compile(job, m.sources());
            if (!with.ok()) throw new IllegalStateException("The planted bug " + m.id() + " does not compile: " + with.errors());
            List<Tests.Outcome> got = runTests(job, with, folder);
            Map<String, Object> line = new LinkedHashMap<>();
            line.put("id", m.id());
            line.put("killed", got.stream().anyMatch(t -> !t.ok()));
            mutants.add(line);
        }
        r.put("mutants", mutants);
    }

    private static List<Tests.Outcome> runTests(Job job, Compiler.Result built, Path folder) throws IOException {
        LabLoader loader = load(built, job, folder);
        List<Tests.Outcome> out = new ArrayList<>();
        try {
            Throwable t = limited(loader, job.checkMs(), () -> Tests.run(loader, out));
            // What the stopped test reported meanwhile says nothing.
            if (t instanceof TimeUp) out.clear();
            if (t != null) out.add(new Tests.Outcome(Tests.FINISH, false, t instanceof TimeUp ? t.getMessage() : Describe.full(t)));
        } finally {
            finish(loader);
        }
        return out;
    }

    // ---------------- limits ----------------

    static final class TimeUp extends Error {
        TimeUp(String m) {
            super(m);
        }
    }

    private static ThreadGroup group = new ThreadGroup("learner");

    /** Runs the code on a thread of its own; returns what it threw, or TimeUp. */
    private static Throwable limited(ClassLoader loader, int limitMs, Expect.Code code) {
        Throwable[] thrown = new Throwable[1];
        Thread t = new Thread(
                group,
                () -> {
                    try {
                        code.run();
                    } catch (InvocationTargetException e) {
                        thrown[0] = e.getCause();
                    } catch (Throwable e) {
                        thrown[0] = e;
                    }
                },
                "main");
        t.setDaemon(true);
        t.setContextClassLoader(loader);
        Guard.set(false);
        long started = System.nanoTime();
        t.start();
        try {
            t.join(limitMs);
            // On a busy computer the code may hardly have run yet: then it gets up to three times as long.
            for (int more = 0; more < 8 && t.isAlive() && starved(t, limitMs); more++) t.join(limitMs / 4);
            if (t.isAlive()) {
                long seconds = Math.max(1, (System.nanoTime() - started) / 1_000_000_000L);
                boolean blocked = t.getState() != Thread.State.RUNNABLE;
                Guard.set(true);
                t.interrupt();
                t.join(1000);
                if (t.isAlive()) stuck(t);
                thrown[0] = new TimeUp("Stopped after " + seconds + (seconds == 1 ? " second. " : " seconds. ")
                        + (blocked
                                ? "Your code was waiting for something that never came: a deadlock, a lock nobody releases, a queue nobody fills?"
                                : "Is there an endless loop?"));
            }
        } catch (InterruptedException e) {
            throw new IllegalStateException(e);
        }
        if (hasMemoryError(thrown[0])) poisoned = true;
        return thrown[0];
    }

    /** The thread wants to run and had less than half of its time, or the whole computer is at its limit. */
    private static boolean starved(Thread t, int limitMs) {
        long ran = ManagementFactory.getThreadMXBean().getThreadCpuTime(t.threadId()) / 1_000_000;
        if (t.getState() == Thread.State.RUNNABLE) return ran < limitMs / 2;
        return ManagementFactory.getOperatingSystemMXBean() instanceof com.sun.management.OperatingSystemMXBean os && os.getCpuLoad() > 0.9;
    }

    private static boolean hasMemoryError(Throwable t) {
        for (int i = 0; t != null && i < 10; t = t.getCause(), i++) if (t instanceof OutOfMemoryError) return true;
        return false;
    }

    private static void stuck(Thread t) {
        if (t.getState() == Thread.State.RUNNABLE || ++leaked > 20) poisoned = true;
    }

    /** After the checks: closes what they opened and ends every thread they started. */
    private static void finish(LabLoader loader) {
        Spring.closeAll();
        Guard.set(true);
        group.interrupt();
        long until = System.nanoTime() + 300_000_000L;
        for (Thread t : alive()) {
            try {
                t.join(Math.max(1, (until - System.nanoTime()) / 1_000_000));
            } catch (InterruptedException e) {
                throw new IllegalStateException(e);
            }
            if (t.isAlive()) stuck(t);
        }
        // Whatever still lives stays in the old group.
        group = new ThreadGroup("learner");
        try {
            loader.close();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static List<Thread> alive() {
        Thread[] all = new Thread[group.activeCount() + 32];
        int n = group.enumerate(all, true);
        return List.of(java.util.Arrays.copyOf(all, n));
    }

    private static void delete(Path folder) {
        if (folder == null) return;
        try (var walk = Files.walk(folder)) {
            for (Path p : walk.sorted(java.util.Comparator.reverseOrder()).toList()) Files.deleteIfExists(p);
        } catch (IOException e) {
            // a file still open on Windows: the service empties the folder at its next start
        }
    }

}
