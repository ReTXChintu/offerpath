package app;

import lab.*;

class Checks {
    private final Spring.App api = Spring.start(App.class);

    private static String job(String title, String salary, String skills, String rest) {
        return "{\"title\": " + title + ", \"salary\": " + salary + ", \"skills\": " + skills + rest + "}";
    }

    private void refused(String json) throws Exception {
        api.post("/jobs", json).expect(400, "The body was " + json);
    }

    private void accepted(String json) throws Exception {
        api.post("/jobs", json).expect(201, "The body was " + json);
    }

    @Check("A good job is accepted, with and without a contact")
    void good() throws Exception {
        accepted(job("\"Dev\"", "0", "[\"Java\"]", ""));
        accepted(job("\"" + "x".repeat(100) + "\"", "5", "[\"Java\", \"SQL\"]", ", \"contact\": {\"email\": \"asha@example.com\"}"));
    }

    @Check("The title: missing, blank or over 100 characters")
    void title() throws Exception {
        refused(job("null", "1", "[\"Java\"]", ""));
        refused(job("\"   \"", "1", "[\"Java\"]", ""));
        refused(job("\"" + "x".repeat(101) + "\"", "1", "[\"Java\"]", ""));
    }

    @Check("The salary: missing or negative")
    void salary() throws Exception {
        refused(job("\"Dev\"", "null", "[\"Java\"]", ""));
        refused(job("\"Dev\"", "-1", "[\"Java\"]", ""));
    }

    @Check("The skills: missing, none, or a blank one")
    void skills() throws Exception {
        refused(job("\"Dev\"", "1", "null", ""));
        refused(job("\"Dev\"", "1", "[]", ""));
        refused(job("\"Dev\"", "1", "[\"Java\", \" \"]", ""));
    }

    @Check("The contact, when there is one, needs a real email")
    void contact() throws Exception {
        refused(job("\"Dev\"", "1", "[\"Java\"]", ", \"contact\": {\"email\": \"asha\"}"));
        refused(job("\"Dev\"", "1", "[\"Java\"]", ", \"contact\": {}"));
    }
}
