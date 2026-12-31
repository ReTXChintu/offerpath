package app;

import lab.*;

class Checks {
    private final Spring.App api = Spring.start(App.class);
    private final JobStore store = api.bean(JobStore.class);

    private Job job(String title, String company) {
        return store.add(title, company);
    }

    @Check("GET /jobs lists the jobs")
    void list() throws Exception {
        int before = store.all().size();
        job("Java Developer", "Acme");
        var res = api.get("/jobs").expect(200);
        Expect.equal(before + 1, res.json().size(), "number of jobs in the answer");
        Expect.equal("Java Developer", res.at("/" + before + "/title"), "title of the last job");
    }

    @Check("GET /jobs?company= filters, ignoring case")
    void filter() throws Exception {
        job("QA", "Zeta");
        job("Tech Lead", "Zeta");
        job("Intern", "Other");
        var res = api.get("/jobs?company=zETa").expect(200);
        Expect.equal(2, res.json().size(), "jobs of the company zETa");
        Expect.equal("Zeta", res.at("/0/company"), "company of the first one");
        Expect.equal(0, api.get("/jobs?company=nobody").expect(200).json().size(), "jobs of a company without jobs");
    }

    @Check("GET /jobs/{id}: the job, or 404")
    void one() throws Exception {
        Job j = job("Java Developer", "Acme");
        var res = api.get("/jobs/" + j.id()).expect(200);
        Expect.equal("Acme", res.at("/company"), "company in the answer");
        api.get("/jobs/999999").expect(404);
    }

    @Check("POST /jobs: 201, the saved job and its address")
    void add() throws Exception {
        var res = api.post("/jobs", "{\"title\": \"Architect\", \"company\": \"Acme\"}").expect(201);
        String id = res.at("/id");
        Expect.equal("Architect", res.at("/title"), "title in the answer");
        String location = res.header("location");
        Expect.that(location != null && location.endsWith("/jobs/" + id), "Location header: expected it to end in /jobs/" + id + ", got " + Expect.show(location) + ".");
        Expect.that(store.find(Long.parseLong(id)).isPresent(), "The job is not in the store.");
    }

    @Check("DELETE /jobs/{id}: 204, and 404 the second time")
    void remove() throws Exception {
        Job j = job("Old job", "Acme");
        var res = api.delete("/jobs/" + j.id()).expect(204);
        Expect.equal("", res.body, "the body of a 204");
        Expect.that(store.find(j.id()).isEmpty(), "The job is still in the store.");
        api.delete("/jobs/" + j.id()).expect(404);
    }
}
