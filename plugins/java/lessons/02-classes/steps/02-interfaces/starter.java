import java.util.List;

interface Notifier {
    void send(String person, String text);

    // TODO: default void sendAll(List<String> people, String text)
    default void sendAll(List<String> people, String text) {
    }
}

class RetryingNotifier implements Notifier {

    RetryingNotifier(Notifier inner, int tries) {
        // TODO
    }

    @Override
    public void send(String person, String text) {
        // TODO
    }
}
