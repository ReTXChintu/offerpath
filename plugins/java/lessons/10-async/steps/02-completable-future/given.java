import java.util.concurrent.CompletableFuture;

interface JobServices {
    CompletableFuture<String> title(long id);

    CompletableFuture<Double> rating(long id);
}
