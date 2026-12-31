import java.util.List;

interface Notifier {
    void send(String person, String text);

    default void sendAll(List<String> people, String text) {
        for (String person : people) send(person, text);
    }
}

class RetryingNotifier implements Notifier {
    private final Notifier inner;
    private final int tries;

    RetryingNotifier(Notifier inner, int tries) {
        this.inner = inner;
        this.tries = tries;
    }

    @Override
    public void send(String person, String text) {
        for (int attempt = 1; ; attempt++) {
            try {
                inner.send(person, text);
                return;
            } catch (RuntimeException e) {
                if (attempt >= tries) throw e;
            }
        }
    }
}
