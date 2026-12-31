package app;

import lab.*;

class Checks {
    private final Spring.App api = Spring.start(App.class);
    private final NoteStore store = api.bean(NoteStore.class);

    @Check("GET /notes lists the notes")
    void list() throws Exception {
        store.add("read about records");
        var res = api.get("/notes").expect(200);
        Expect.equal(store.all().size(), res.json().size(), "number of notes in the answer");
    }

    @Check("GET /notes?pinned= filters")
    void filter() throws Exception {
        Note a = store.add("pinned one");
        store.add("another one");
        store.pin(a.id());
        long pinned = store.all().stream().filter(Note::pinned).count();
        Expect.equal(pinned, api.get("/notes?pinned=true").expect(200).json().size(), "notes with pinned=true");
        Expect.equal(store.all().size() - pinned, api.get("/notes?pinned=false").expect(200).json().size(), "notes with pinned=false");
    }

    @Check("GET /notes/{id}: the note, or 404")
    void one() throws Exception {
        Note n = store.add("one");
        Expect.equal("one", api.get("/notes/" + n.id()).expect(200).at("/text"), "text in the answer");
        api.get("/notes/999999").expect(404);
    }

    @Check("POST /notes: 201, the saved note and its address")
    void add() throws Exception {
        var res = api.post("/notes", "{\"text\": \"new\"}").expect(201);
        Expect.equal("new", res.at("/text"), "text in the answer");
        String location = res.header("location");
        Expect.that(location != null && location.endsWith("/notes/" + res.at("/id")), "The Location header is " + Expect.show(location) + ".");
    }

    @Check("PUT /notes/{id}/pin: 204, or 404")
    void pin() throws Exception {
        Note n = store.add("pin me");
        api.put("/notes/" + n.id() + "/pin", null).expect(204);
        Expect.that(store.find(n.id()).orElseThrow().pinned(), "The note is not pinned in the store.");
        api.put("/notes/999999/pin", null).expect(404);
    }
}
