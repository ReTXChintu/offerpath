import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

// Given: interface JobServices {
//            CompletableFuture<String> title(long id);
//            CompletableFuture<Double> rating(long id);
//        }

class JobPage {
    private static final String NO_RATING = "no rating";

    private final JobServices services;

    JobPage(JobServices services) {
        this.services = services;
    }

    CompletableFuture<String> load(long id) {
        CompletableFuture<String> title = services.title(id);
        CompletableFuture<String> rating = services.rating(id)
                .thenApply(String::valueOf)
                .completeOnTimeout(NO_RATING, 200, TimeUnit.MILLISECONDS)
                .exceptionally(e -> NO_RATING);
        return title.thenCombine(rating, (t, r) -> t + " (" + r + ")");
    }
}
