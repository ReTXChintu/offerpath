import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

// Given: interface JobServices {
//            CompletableFuture<String> title(long id);
//            CompletableFuture<Double> rating(long id);
//        }

class JobPage {
    private final JobServices services;

    JobPage(JobServices services) {
        this.services = services;
    }

    CompletableFuture<String> load(long id) {
        return services.title(id)
                .thenCompose(title -> services.rating(id).thenApply(rating -> title + " (" + rating + ")"));
    }
}
