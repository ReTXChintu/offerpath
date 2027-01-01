package app;

import lab.*;

class Checks {
    private final Spring.App api = Spring.start(App.class);

    private static Spring.Res problem(Spring.Res res, int status) {
        res.expect(status);
        Expect.contains(res.header("content-type"), "application/problem+json", "The content type of the answer");
        Expect.equal("" + status, res.at("/status"), "\"status\" in the answer");
        return res;
    }

    @Check("A job that isn't there: 404 as a problem")
    void notFound() throws Exception {
        var res = problem(api.get("/jobs/7"), 404);
        Expect.equal("Job not found", res.at("/title"), "\"title\"");
        Expect.equal("There is no job 7", res.at("/detail"), "\"detail\"");
    }

    @Check("A closed job: 409")
    void closed() throws Exception {
        var res = problem(api.post("/jobs/7/apply", "{\"name\": \"Asha\", \"email\": \"asha@example.com\"}"), 409);
        Expect.equal("Job is closed", res.at("/title"), "\"title\"");
        Expect.equal("Job 7 takes no more applications", res.at("/detail"), "\"detail\"");
    }

    @Check("A failed validation: 400 with a message per field")
    void invalid() throws Exception {
        var res = problem(api.post("/jobs/7/apply", "{\"name\": \" \", \"email\": \"asha\"}"), 400);
        Expect.equal("must not be blank", res.at("/errors/name"), "\"errors\".\"name\"");
        Expect.contains(res.at("/errors/email"), "email address", "\"errors\".\"email\"");
        Expect.equal(1, api.post("/jobs/7/apply", "{\"name\": \"\", \"email\": \"asha@example.com\"}").json().at("/errors").size(), "number of errors when only the name is wrong");
    }

    @Check("Anything else: 500 without the exception's message")
    void unexpected() throws Exception {
        var res = problem(api.get("/jobs/13"), 500);
        Expect.equal("Something went wrong", res.at("/title"), "\"title\"");
        Expect.that(!res.body.contains("db-7") && !res.body.contains("jobs_rw"), "The answer tells the caller about the database server: " + res.body);
    }

    @Check("The catch-all doesn't swallow Spring's own errors: broken JSON is a 400, a wrong method a 405")
    void springs() throws Exception {
        String why = "Your handler for Exception caught this one too. Spring's own web exceptions need their own handling.";
        api.post("/jobs/7/apply", "{\"name\": ").expect(400, why);
        api.delete("/jobs/7").expect(405, why);
        api.get("/jobs/abc").expect(400, why);
    }
}
