package app;

import lab.*;

class Checks {
    private static String client(String... settings) {
        return Spring.start(App.class, settings).bean(SearchClient.class).describe();
    }

    private static void refused(String setting) {
        try {
            Spring.start(App.class, setting);
        } catch (RuntimeException e) {
            return;
        }
        throw Expect.fail("The application starts with " + setting + ".");
    }

    @Check("The settings come from application.properties, the timeout is 2 seconds")
    void file() {
        Expect.equal("http://localhost max 20 timeout 2000 ms", client(), "describe()");
        Expect.equal("http://localhost max 7 timeout 500 ms", client("search.max-results=7", "search.timeout=500ms"),
                "describe() with --search.max-results=7 --search.timeout=500ms");
    }

    @Check("With the profile prod its file wins")
    void prod() {
        Expect.equal("https://api.example.com max 100 timeout 2000 ms", client("spring.profiles.active=prod"), "describe() in the profile prod");
    }

    @Check("A wrong value stops the start")
    void invalid() {
        client(); // it starts at all
        refused("search.max-results=0");
        refused("search.max-results=501");
        refused("search.base-url=");
    }

    @Check("prod has the SmtpMailer, all others the ConsoleMailer")
    void mailers() {
        Expect.equal("smtp", Spring.start(App.class, "spring.profiles.active=prod").bean(Mailer.class).name(), "the mailer in the profile prod");
        Expect.equal("console", Spring.start(App.class).bean(Mailer.class).name(), "the mailer without a profile");
        Expect.equal("console", Spring.start(App.class, "spring.profiles.active=test").bean(Mailer.class).name(), "the mailer in the profile test");
    }
}
