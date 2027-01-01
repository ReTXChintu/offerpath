import java.util.ArrayList;
import java.util.List;
import lab.*;

class Checks {
    /** Writes down what happens; fails at the named event. */
    private static final class TestPool implements Pool {
        final List<String> log = new ArrayList<>();
        final List<String> failAt;

        TestPool(String... failAt) {
            this.failAt = List.of(failAt);
        }

        private void event(String e) {
            log.add(e);
            if (failAt.contains(e)) throw new IllegalStateException(e + " failed");
        }

        @Override
        public Connection open(String name) {
            event("open " + name);
            return new Connection() {
                @Override
                public List<String> rows() {
                    event("rows");
                    return List.of("a", "b");
                }

                @Override
                public void write(String row) {
                    event("write " + row);
                }

                @Override
                public void close() {
                    event("close " + name);
                }
            };
        }
    }

    private static void failing(String at, List<String> expectedCloses) {
        TestPool pool = new TestPool(at);
        IllegalStateException e = Expect.throwsA(IllegalStateException.class, () -> Export.copy(pool), "copy, when \"" + at + "\" fails");
        Expect.equal(at + " failed", e.getMessage(), "the exception that reaches the caller");
        Expect.equal(expectedCloses, pool.log.stream().filter(l -> l.startsWith("close")).sorted().toList(), "connections closed when \"" + at + "\" fails");
    }

    @Check("It copies the rows and closes in reverse order")
    void works() {
        TestPool pool = new TestPool();
        Expect.equal(2, Export.copy(pool), "copy(pool)");
        Expect.equal(List.of("open read", "open write", "rows", "write a", "write b", "close write", "close read"), pool.log, "what happened");
    }

    @Check("Reading or writing fails: both are closed")
    void body() {
        failing("rows", List.of("close read", "close write"));
        failing("write b", List.of("close read", "close write"));
    }

    @Check("The second connection can't be opened: the first is closed")
    void open() {
        failing("open write", List.of("close read"));
    }

    @Check("Closing fails too: the first error survives, the other is suppressed")
    void suppressed() {
        TestPool pool = new TestPool("write a", "close write");
        IllegalStateException e = Expect.throwsA(IllegalStateException.class, () -> Export.copy(pool), "copy, when writing and closing fail");
        Expect.equal("write a failed", e.getMessage(), "the exception that reaches the caller");
        Expect.equal(1, e.getSuppressed().length, "number of suppressed exceptions");
        Expect.that(pool.log.contains("close read"), "The connection \"read\" was not closed.");
    }
}
