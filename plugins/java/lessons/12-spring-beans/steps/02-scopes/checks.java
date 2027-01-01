package app;

import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.stream.IntStream;
import lab.*;

class Checks {
    private static ReportService service() {
        return Spring.start(App.class).bean(ReportService.class);
    }

    @Check("One report")
    void one() {
        Expect.equal("#1 java, #2 sql", service().create(List.of("java", "sql")), "the first report");
    }

    @Check("The next report starts empty")
    void next() {
        service().create(List.of("java", "sql"));
        Expect.equal("#1 kafka", service().create(List.of("kafka")), "a report with one line, after another report");
    }

    @Check("ReportService is still one bean, ReportBuilder still a prototype")
    void scopes() {
        var app = Spring.start(App.class);
        Expect.that(app.bean(ReportService.class) == app.bean(ReportService.class), "ReportService should stay a singleton.");
        Expect.that(app.bean(ReportBuilder.class) != app.bean(ReportBuilder.class), "ReportBuilder should stay a prototype.");
    }

    @Check("Many requests at the same time don't mix their lines")
    void parallel() {
        ReportService service = service();
        List<CompletableFuture<String>> all = IntStream.range(0, 40)
                .mapToObj(i -> CompletableFuture.supplyAsync(() -> service.create(List.of("a" + i, "b" + i))))
                .toList();
        for (int i = 0; i < all.size(); i++)
            Expect.equal("#1 a" + i + ", #2 b" + i, all.get(i).join(), "report " + i + " of 40 made at the same time");
    }
}
