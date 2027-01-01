package app;

import java.time.Duration;
import java.util.List;
import javax.crypto.spec.SecretKeySpec;
import lab.*;

class Checks {
    private final Spring.App api = Spring.start(App.class);

    private static String[] token(String user, List<String> roles, Duration validFor) throws Exception {
        return new String[] {"Authorization", "Bearer " + Tokens.issue(user, roles, validFor, Tokens.KEY)};
    }

    private static String[] asha() throws Exception {
        return token("asha", List.of("USER"), Duration.ofMinutes(5));
    }

    @Check("With a valid token GET /me returns the subject")
    void me() throws Exception {
        Expect.equal("asha", api.get("/me", asha()).expect(200, "The token is valid.").body, "GET /me with asha's token");
        Expect.equal("ravi", api.get("/me", token("ravi", List.of(), Duration.ofMinutes(5))).expect(200, "The token is valid.").body, "GET /me with ravi's token, without any role");
    }

    @Check("No token, or a broken one: 401")
    void none() throws Exception {
        api.get("/me").expect(401, "This was sent without a token.");
        api.get("/me", "Authorization", "Bearer not.a.token").expect(401, "This was sent with a text that is no token.");
    }

    @Check("An expired token: 401")
    void expired() throws Exception {
        api.get("/me", token("asha", List.of("USER"), Duration.ofMinutes(-10))).expect(401, "The token expired 10 minutes ago.");
    }

    @Check("A token signed with another key: 401")
    void forged() throws Exception {
        String forged = Tokens.issue("admin", List.of("ADMIN"), Duration.ofMinutes(5),
                new SecretKeySpec("a-key-that-an-attacker-made-up!!".getBytes(), "HmacSHA256"));
        api.get("/admin/stats", "Authorization", "Bearer " + forged).expect(401, "The token was signed with another key.");
    }

    @Check("GET /admin/stats: 200 for ADMIN, 403 for others")
    void roles() throws Exception {
        api.get("/admin/stats", token("boss", List.of("USER", "ADMIN"), Duration.ofMinutes(5))).expect(200, "The token's roles are USER and ADMIN.");
        api.get("/admin/stats", asha()).expect(403, "The token's only role is USER.");
    }
}
