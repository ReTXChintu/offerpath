package lab;

import java.util.ArrayList;
import java.util.List;

/** Exceptions in words, with the learner's own line. */
public final class Describe {
    private Describe() {}

    /** The learner's file, as the compiler and stack traces name it. */
    public static final String MAIN = "Main.java";

    public static String shortly(Throwable e) {
        String name = e.getClass().getSimpleName();
        if (name.isEmpty()) name = e.getClass().getName();
        return e.getMessage() == null ? name : name + ": " + Expect.cut(e.getMessage(), 700);
    }

    /** " (your code, line N)" for the innermost frame in the learner's file, or "". */
    public static String where(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause() == t ? null : t.getCause())
            for (StackTraceElement f : t.getStackTrace())
                if (MAIN.equals(f.getFileName()) && f.getLineNumber() > 0) return " (your code, line " + f.getLineNumber() + ")";
        return "";
    }

    /** The exception, its line and its causes. */
    public static String full(Throwable e) {
        if (e instanceof StackOverflowError)
            return "StackOverflowError" + where(e)
                    + ": your code called itself too deeply. Is there a recursion without an end, or two methods that call each other?";
        if (e instanceof OutOfMemoryError)
            return "OutOfMemoryError: your code used all of the memory it may use ("
                    + Runtime.getRuntime().maxMemory() / 1024 / 1024
                    + " MB). Look for a loop that keeps adding to a list, a map or a string.";
        List<String> parts = new ArrayList<>();
        parts.add(shortly(e) + where(e));
        Throwable last = e;
        for (Throwable c = e.getCause(); c != null && c != last && parts.size() < 4; last = c, c = c.getCause())
            if (c.getMessage() == null || !String.valueOf(last.getMessage()).contains(c.getMessage()))
                parts.add("caused by " + shortly(c));
        return String.join("\n", parts);
    }
}
