package lab;

import java.util.Arrays;
import java.util.Collection;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

/** Friendly assertions for the hidden checks: "what: expected X, got Y". */
public final class Expect {
    private Expect() {}

    /** Code that may throw anything. */
    @FunctionalInterface
    public interface Code {
        void run() throws Throwable;
    }

    public static void that(boolean condition, String message) {
        if (!condition) throw new CheckFailed(message);
    }

    public static CheckFailed fail(String message) {
        throw new CheckFailed(message);
    }

    public static void equal(Object expected, Object actual, String what) {
        equal(expected, actual, what, null);
    }

    public static void equal(Object expected, Object actual, String what, String hint) {
        if (same(expected, actual)) return;
        throw new CheckFailed(
                what + ": expected " + show(expected) + ", got " + show(actual) + "." + (hint == null ? "" : " " + hint),
                show(expected),
                show(actual));
    }

    /** Numbers compare by value whatever their box (an int 3 equals a long 3); the rest with equals. */
    private static boolean same(Object a, Object b) {
        if (a instanceof Number x && b instanceof Number y && whole(x) && whole(y)) return x.longValue() == y.longValue();
        return Objects.deepEquals(a, b);
    }

    private static boolean whole(Number n) {
        return n instanceof Integer || n instanceof Long || n instanceof Short || n instanceof Byte;
    }

    public static void close(double expected, double actual, String what) {
        if (Math.abs(expected - actual) > 0.001)
            throw new CheckFailed(what + ": expected " + expected + ", got " + actual + ".", "" + expected, "" + actual);
    }

    public static void contains(String text, String part, String what) {
        if (text == null || !text.toLowerCase().contains(part.toLowerCase()))
            throw new CheckFailed(what + ": expected it to contain " + show(part) + ", got " + show(cut(text, 300)) + ".");
    }

    /** Runs the code, wants an exception of this type and returns it. */
    public static <T extends Throwable> T throwsA(Class<T> type, Code code, String what) {
        try {
            code.run();
        } catch (Guard.Stopped | CheckFailed e) {
            throw e;
        } catch (Throwable e) {
            if (type.isInstance(e)) return type.cast(e);
            CheckFailed failed = new CheckFailed(
                    what + ": expected " + type.getSimpleName() + ", but got " + Describe.shortly(e) + Describe.where(e) + ".",
                    type.getSimpleName(),
                    e.getClass().getSimpleName());
            failed.initCause(e);
            throw failed;
        }
        throw new CheckFailed(
                what + ": expected " + type.getSimpleName() + ", but nothing was thrown.", type.getSimpleName(), "no exception");
    }

    public static String cut(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max) + "…";
    }

    /** A value as the learner reads it: strings in quotes, arrays and collections element by element. */
    public static String show(Object v) {
        return cut(render(v), 600);
    }

    private static String render(Object v) {
        if (v instanceof String s) return '"' + s.replace("\n", "\\n") + '"';
        if (v instanceof Character c) return "'" + c + "'";
        if (v instanceof Object[] a) return Arrays.stream(a).map(Expect::render).collect(Collectors.joining(", ", "[", "]"));
        if (v instanceof int[] a) return Arrays.toString(a);
        if (v instanceof long[] a) return Arrays.toString(a);
        if (v instanceof double[] a) return Arrays.toString(a);
        if (v instanceof Map<?, ?> m)
            return m.entrySet().stream()
                    .map(e -> render(e.getKey()) + "=" + render(e.getValue()))
                    .collect(Collectors.joining(", ", "{", "}"));
        if (v instanceof Collection<?> c) return c.stream().map(Expect::render).collect(Collectors.joining(", ", "[", "]"));
        return String.valueOf(v);
    }
}
