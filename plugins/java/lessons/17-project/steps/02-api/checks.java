package app;

import java.util.TreeSet;
import lab.*;

class Checks {
    private final Spring.App api = Spring.start(App.class);

    private Spring.Res add(String company, String title) throws Exception {
        return api.post("/applications", "{\"company\": \"" + company + "\", \"title\": \"" + title + "\"}");
    }

    private Spring.Res move(String id, String status) throws Exception {
        return api.patch("/applications/" + id + "/status", "{\"status\": \"" + status + "\"}");
    }

    @Check("POST /applications: 201, Location and the view")
    void add() throws Exception {
        var res = add("Acme", "Java Developer").expect(201);
        Expect.equal("Acme", res.at("/company"), "company");
        Expect.equal("Java Developer", res.at("/title"), "title");
        Expect.equal("SAVED", res.at("/status"), "status");
        String location = res.header("location");
        Expect.that(location != null && location.endsWith("/applications/" + res.at("/id")), "The Location header is " + Expect.show(location) + ".");
        Expect.equal(new TreeSet<>(java.util.List.of("appliedOn", "company", "id", "status", "title")), new TreeSet<>(res.json().propertyNames()), "the fields of the view");
    }

    @Check("A blank company or title: 400")
    void blank() throws Exception {
        add(" ", "Dev").expect(400);
        add("Acme", "").expect(400);
        api.post("/applications", "{}").expect(400);
    }

    @Check("The same job twice: 409 with the message")
    void duplicate() throws Exception {
        add("Twice", "Dev").expect(201);
        var res = add("twice", "DEV").expect(409);
        Expect.equal("There is already an application for DEV at twice", res.at("/detail"), "\"detail\"");
    }

    @Check("PATCH moves the application; a wrong move is a 409, a missing status a 400, an unknown id a 404")
    void patch() throws Exception {
        String id = add("Move Ltd", "Dev").expect(201).at("/id");
        var res = move(id, "APPLIED").expect(200);
        Expect.equal("APPLIED", res.at("/status"), "status");
        Expect.that(res.at("/appliedOn") != null, "appliedOn is empty after the move to APPLIED.");
        Expect.equal("An application can't move from APPLIED to OFFER", move(id, "OFFER").expect(409).at("/detail"), "\"detail\" of a wrong move");
        api.patch("/applications/" + id + "/status", "{}").expect(400);
        move(id, "HAPPY").expect(400);
        move("987654", "APPLIED").expect(404);
    }

    @Check("GET pages: newest first, with the total, 20 by default")
    void list() throws Exception {
        for (int i = 0; i < 25; i++) add("Page Ltd", "Job " + i).expect(201);
        var first = api.get("/applications").expect(200);
        Expect.equal(20, first.json().at("/items").size(), "items without any parameter");
        Expect.equal("Job 24", first.at("/items/0/title"), "title of the first item");
        var second = api.get("/applications?page=1&size=10").expect(200);
        Expect.equal(10, second.json().at("/items").size(), "items with page=1&size=10");
        Expect.equal("Job 14", second.at("/items/0/title"), "title of the first item on that page");
        Expect.that(Integer.parseInt(second.at("/total")) >= 25, "The total is " + second.at("/total") + ", and there are at least 25.");
    }

    @Check("GET filters by status, and caps the size")
    void filter() throws Exception {
        String id = add("Filter Ltd", "Dev").expect(201).at("/id");
        move(id, "APPLIED").expect(200);
        move(id, "INTERVIEW").expect(200);
        var res = api.get("/applications?status=INTERVIEW").expect(200);
        Expect.equal("1", res.at("/total"), "total with status=INTERVIEW");
        Expect.equal(id, res.at("/items/0/id"), "id of the item");
        api.get("/applications?size=51").expect(400);
        api.get("/applications?size=0").expect(400);
        api.get("/applications?size=50").expect(200);
    }
}
