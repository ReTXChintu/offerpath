package app;

import lab.*;

class Checks {
    private final Spring.App api = Spring.start(App.class);

    private Spring.Res health(long minutes) throws Exception {
        api.bean(JobFeed.class).minutes = minutes;
        Spring.Res res = api.get("/actuator/health");
        if (res.at("/components/jobFeed") == null)
            throw Expect.fail("The answer of /actuator/health has no part with the name jobFeed: " + res.body);
        return res;
    }

    @Check("A fresh import: UP, with the minutes")
    void up() throws Exception {
        var res = health(5).expect(200);
        Expect.equal("UP", res.at("/components/jobFeed/status"), "the status of jobFeed");
        Expect.equal("5", res.at("/components/jobFeed/details/minutesSinceImport"), "the detail minutesSinceImport");
    }

    @Check("60 minutes are still fine, 61 are not")
    void edge() throws Exception {
        Expect.equal("UP", health(60).at("/components/jobFeed/status"), "the status after 60 minutes");
        var res = health(61).expect(503);
        Expect.equal("DOWN", res.at("/components/jobFeed/status"), "the status after 61 minutes");
        Expect.equal("61", res.at("/components/jobFeed/details/minutesSinceImport"), "the detail minutesSinceImport");
        Expect.equal("DOWN", res.at("/status"), "the status of the whole application");
    }

    @Check("The feed can't be reached: DOWN with an error, and still an answer")
    void error() throws Exception {
        var res = health(-1).expect(503);
        Expect.equal("DOWN", res.at("/components/jobFeed/status"), "the status of jobFeed");
        Expect.contains(res.at("/components/jobFeed/details/error"), "partner not reachable", "the detail error");
    }

    @Check("Nothing but health is open")
    void closed() throws Exception {
        api.get("/actuator/env").expect(404);
        api.get("/actuator/heapdump").expect(404);
    }
}
