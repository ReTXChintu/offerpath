import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import lab.*;

class Checks {
    /** A server with one thread, so every request gets the same one. */
    private static String[] onOneThread(String... users) throws Exception {
        String[] seen = new String[users.length];
        try (ExecutorService pool = Executors.newFixedThreadPool(1)) {
            for (int i = 0; i < users.length; i++) {
                String user = users[i];
                seen[i] = pool.submit(() -> RequestHandler.handle(user, () -> "I am " + CurrentUser.get())).get();
            }
        }
        return seen;
    }

    @Check("The action sees its own user")
    void own() throws Exception {
        Expect.equal(new String[] {"I am asha", "I am ravi"}, onOneThread("asha", "ravi"), "two requests on one thread");
    }

    @Check("A request without a user doesn't see the last one")
    void anonymous() throws Exception {
        Expect.equal(new String[] {"I am asha", "I am null"}, onOneThread("asha", null), "asha's request, then one without a user, on the same thread");
    }

    @Check("After a request nothing is left on the thread")
    void clean() {
        RequestHandler.handle("asha", () -> "done");
        Expect.equal(null, CurrentUser.get(), "CurrentUser.get() after the request");
    }

    @Check("Also when the action throws, and the exception reaches the caller")
    void failing() {
        var e = Expect.throwsA(IllegalStateException.class, () -> RequestHandler.handle("asha", () -> {
            throw new IllegalStateException("no such job");
        }), "handle, with an action that throws");
        Expect.equal("no such job", e.getMessage(), "the exception's message");
        Expect.equal(null, CurrentUser.get(), "CurrentUser.get() after the failed request");
    }
}
