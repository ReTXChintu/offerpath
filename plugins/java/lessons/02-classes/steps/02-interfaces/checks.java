import java.util.ArrayList;
import java.util.List;
import lab.*;

class Checks {
    /** Fails the first `failures` times, then writes down what it sent. */
    private static final class Flaky implements Notifier {
        final List<String> sent = new ArrayList<>();
        int calls;
        int failures;

        Flaky(int failures) {
            this.failures = failures;
        }

        @Override
        public void send(String person, String text) {
            calls++;
            if (failures-- > 0) throw new IllegalStateException("mail server busy, call " + calls);
            sent.add(person + ": " + text);
        }
    }

    @Check("sendAll sends the text to each person, in order")
    void all() {
        List<String> sent = new ArrayList<>();
        Notifier n = (person, text) -> sent.add(person + ": " + text);
        n.sendAll(List.of("asha", "ravi"), "hello");
        Expect.equal(List.of("asha: hello", "ravi: hello"), sent, "what was sent");
    }

    @Check("A send that works is done once")
    void once() {
        Flaky f = new Flaky(0);
        new RetryingNotifier(f, 3).send("asha", "hi");
        Expect.equal(List.of("asha: hi"), f.sent, "what was sent");
        Expect.equal(1, f.calls, "calls to the inner notifier");
    }

    @Check("Two failures, then it works: three calls, one message")
    void retry() {
        Flaky f = new Flaky(2);
        new RetryingNotifier(f, 3).send("asha", "hi");
        Expect.equal(3, f.calls, "calls to the inner notifier");
        Expect.equal(List.of("asha: hi"), f.sent, "what was sent");
    }

    @Check("When every try fails, the last exception reaches the caller")
    void gone() {
        Flaky f = new Flaky(10);
        IllegalStateException e =
                Expect.throwsA(IllegalStateException.class, () -> new RetryingNotifier(f, 3).send("asha", "hi"), "send, with a mail server that is down");
        Expect.equal("mail server busy, call 3", e.getMessage(), "the exception's message");
        Expect.equal(3, f.calls, "calls to the inner notifier");
    }

    @Check("Through the interface: sendAll retries each person")
    void both() {
        Flaky f = new Flaky(1);
        Notifier n = new RetryingNotifier(f, 2);
        n.sendAll(List.of("asha", "ravi"), "hi");
        Expect.equal(List.of("asha: hi", "ravi: hi"), f.sent, "what was sent");
    }
}
