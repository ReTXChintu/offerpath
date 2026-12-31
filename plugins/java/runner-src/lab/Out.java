package lab;

import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;

/** What the learner's code prints, kept per job (System.out and System.err both come here). */
public final class Out {
    private Out() {}

    private static final int MAX = 200_000;
    private static final ByteArrayOutputStream BUFFER = new ByteArrayOutputStream();

    static void capture() {
        PrintStream out = new PrintStream(
                new OutputStream() {
                    @Override
                    public void write(int b) {
                        synchronized (BUFFER) {
                            if (BUFFER.size() < MAX) BUFFER.write(b);
                        }
                    }

                    @Override
                    public void write(byte[] b, int off, int len) {
                        synchronized (BUFFER) {
                            if (BUFFER.size() < MAX) BUFFER.write(b, off, len);
                        }
                    }
                },
                true,
                StandardCharsets.UTF_8);
        System.setOut(out);
        System.setErr(out);
        System.setIn(java.io.InputStream.nullInputStream());
    }

    static void clear() {
        synchronized (BUFFER) {
            BUFFER.reset();
        }
    }

    static String all() {
        synchronized (BUFFER) {
            return BUFFER.toString(StandardCharsets.UTF_8).replace("\r\n", "\n");
        }
    }

    /** Runs the code and returns what it printed (it stays in the output panel too). */
    public static String of(Expect.Code code) throws Throwable {
        int before = all().length();
        code.run();
        return all().substring(before);
    }
}
