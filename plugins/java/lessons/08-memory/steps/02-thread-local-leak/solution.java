import java.util.function.Supplier;

class CurrentUser {
    private static final ThreadLocal<String> USER = new ThreadLocal<>();

    static void set(String user) {
        USER.set(user);
    }

    static String get() {
        return USER.get();
    }

    static void clear() {
        USER.remove();
    }
}

class RequestHandler {
    static String handle(String user, Supplier<String> action) {
        CurrentUser.set(user);
        try {
            return action.get();
        } finally {
            CurrentUser.clear();
        }
    }
}
