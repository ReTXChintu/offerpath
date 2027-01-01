import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import lab.*;

class Checks {
    /** Answers only when the check says so. */
    private static final class Manual implements JobServices {
        CompletableFuture<String> title;
        CompletableFuture<Double> rating;

        @Override
        public CompletableFuture<String> title(long id) {
            return title = new CompletableFuture<>();
        }

        @Override
        public CompletableFuture<Double> rating(long id) {
            return rating = new CompletableFuture<>();
        }
    }

    private static String soon(CompletableFuture<String> page, String when) throws Exception {
        try {
            return page.get(1500, TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            throw Expect.fail("The page was still not there 1.5 seconds " + when + ".");
        }
    }

    @Check("Both calls are started at once")
    void parallel() {
        Manual m = new Manual();
        CompletableFuture<String> page = new JobPage(m).load(7);
        Expect.that(m.title != null, "The title was never asked for.");
        Expect.that(m.rating != null, "The rating is only asked for when the title is there, so the two waiting times add up.");
        Expect.that(!page.isDone(), "The page is done although no service has answered yet.");
    }

    @Check("Title and rating together")
    void both() throws Exception {
        Manual m = new Manual();
        CompletableFuture<String> page = new JobPage(m).load(7);
        if (m.rating != null) m.rating.complete(4.2);
        m.title.complete("Java Developer");
        if (m.rating != null) m.rating.complete(4.2);
        Expect.equal("Java Developer (4.2)", soon(page, "after both answers"), "the page");
    }

    @Check("The rating fails: the page comes without it")
    void ratingFails() throws Exception {
        CompletableFuture<String> page = new JobPage(new JobServices() {
            @Override
            public CompletableFuture<String> title(long id) {
                return CompletableFuture.completedFuture("Java Developer");
            }

            @Override
            public CompletableFuture<Double> rating(long id) {
                return CompletableFuture.failedFuture(new IllegalStateException("rating service down"));
            }
        }).load(7);
        try {
            Expect.equal("Java Developer (no rating)", soon(page, "after the rating failed"), "the page");
        } catch (ExecutionException e) {
            throw Expect.fail("The whole page failed because of the rating: " + e.getCause().getMessage());
        }
    }

    @Check("The rating never answers: the page comes after about 200 ms")
    void ratingHangs() throws Exception {
        Manual m = new Manual();
        CompletableFuture<String> page = new JobPage(m).load(7);
        m.title.complete("Java Developer");
        Expect.equal("Java Developer (no rating)", soon(page, "after the title, with a rating service that hangs"), "the page");
    }

    @Check("The title fails: the page fails")
    void titleFails() throws Exception {
        Manual m = new Manual();
        CompletableFuture<String> page = new JobPage(m).load(7);
        m.title.completeExceptionally(new IllegalStateException("no job 7"));
        if (m.rating != null) m.rating.complete(4.2);
        Expect.throwsA(ExecutionException.class, () -> soon(page, "after the title failed"), "the page of a job without a title");
    }
}
