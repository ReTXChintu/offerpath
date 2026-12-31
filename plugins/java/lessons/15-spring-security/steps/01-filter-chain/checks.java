package app;

import java.util.Base64;
import lab.*;

class Checks {
    private final Spring.App api = Spring.start(App.class);

    private static final String[] ASHA = basic("asha", "pw-asha");
    private static final String[] ADMIN = basic("admin", "pw-admin");

    private static String[] basic(String user, String password) {
        return new String[] {"Authorization", "Basic " + Base64.getEncoder().encodeToString((user + ":" + password).getBytes())};
    }

    @Check("Everybody may read the jobs")
    void open() throws Exception {
        Expect.equal("jobs", api.get("/jobs").expect(200).body, "GET /jobs without a login");
        Expect.equal("job 7", api.get("/jobs/7").expect(200).body, "GET /jobs/7 without a login");
    }

    @Check("The drafts: 401 without a login, 403 for asha, 200 for admin")
    void drafts() throws Exception {
        api.get("/jobs/drafts").expect(401, "This was sent without a login.");
        api.get("/jobs/drafts", ASHA).expect(403, "This was sent as asha, who has the role USER.");
        api.get("/jobs/drafts", ADMIN).expect(200, "This was sent as admin.");
    }

    @Check("POST /jobs: 401 without a login, 200 with one")
    void post() throws Exception {
        api.post("/jobs", "{}").expect(401, "This was sent without a login.");
        api.post("/jobs", "{}", ASHA).expect(200, "This was sent as asha, with the right password.");
        api.post("/jobs", "{}", basic("asha", "wrong")).expect(401, "This was sent with a wrong password.");
    }

    @Check("DELETE: only for admin")
    void delete() throws Exception {
        api.delete("/jobs/7").expect(401, "This was sent without a login.");
        api.delete("/jobs/7", ASHA).expect(403, "This was sent as asha, who has the role USER.");
        api.delete("/jobs/7", ADMIN).expect(200, "This was sent as admin.");
    }

    @Check("Everything else needs a login")
    void rest() throws Exception {
        api.get("/profile").expect(401, "This was sent without a login.");
        api.get("/profile", ASHA).expect(200, "This was sent as asha.");
    }

    @Check("No session: the server sets no cookie")
    void stateless() throws Exception {
        Expect.equal(null, api.get("/profile", ASHA).header("set-cookie"), "the Set-Cookie header after a login");
        Expect.equal(null, api.post("/jobs", "{}").header("set-cookie"), "the Set-Cookie header after a request without a login");
    }
}
