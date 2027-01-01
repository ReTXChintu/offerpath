import java.util.function.Supplier;

class CurrentUser {
    private static final ThreadLocal<String> USER = new ThreadLocal<>();

    static void set(String user) {
        USER.set(user);
    }

    static String get() {
        return USER.get();
    }

    // TODO: a way to clear it
}

class RequestHandler {
    static String handle(String user, Supplier<String> action) {
        if (user != null) CurrentUser.set(user);
        return action.get();
    }
}
