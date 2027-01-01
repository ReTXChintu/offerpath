package lab;

/**
 * What the learner's compiled code calls (see Rewriter): a check at every
 * method entry and every jump back, so an endless loop ends when the time is
 * up without losing the JVM, and a stand-in for System.exit, which would stop
 * the runner itself.
 */
public final class Guard {
    private Guard() {}

    /** Thrown inside the learner's code when its time is up. */
    public static final class Stopped extends ThreadDeathLike {
        Stopped() {
            super("Stopped");
        }
    }

    /** Thrown instead of leaving the JVM. */
    public static final class ExitCalled extends ThreadDeathLike {
        public final int status;

        ExitCalled(int status) {
            super("Your code called System.exit(" + status + "), which ends the whole Java process: in a server that stops every request. Return or throw instead.");
            this.status = status;
        }
    }

    /** An Error, so `catch (Exception e)` in the learner's code doesn't swallow it. */
    public static class ThreadDeathLike extends Error {
        ThreadDeathLike(String message) {
            super(message);
        }
    }

    private static volatile boolean stopped;

    static void set(boolean stop) {
        stopped = stop;
    }

    public static void tick() {
        if (stopped) throw new Stopped();
    }

    public static void exit(int status) {
        throw new ExitCalled(status);
    }

    public static void exit(Runtime runtime, int status) {
        throw new ExitCalled(status);
    }
}
