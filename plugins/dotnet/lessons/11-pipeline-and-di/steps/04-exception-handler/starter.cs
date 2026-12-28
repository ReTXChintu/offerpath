using Microsoft.AspNetCore.Diagnostics;

var builder = WebApplication.CreateBuilder(args);
// TODO: AddProblemDetails and AddExceptionHandler<GlobalExceptionHandler>

var app = builder.Build();
// TODO: UseExceptionHandler (first)

app.MapGet("/jobs/{id:int}", (int id) =>
{
    // TODO: log "Fetched job {JobId}" at Information (inject ILogger<Program>)
    if (id != 1) throw new NotFoundException($"Job {id} does not exist");
    return new { id, title = ".NET Developer" };
});

app.MapGet("/search", (int page) =>
{
    if (page < 1) throw new ArgumentException("Page must be 1 or more");
    return new { page };
});

app.MapGet("/boom", () =>
{
    // An unexpected error with a secret in it. It must never reach the client.
    throw new InvalidOperationException("DB connection failed: password=Pa$$w0rd");
});

app.Run();

public class NotFoundException(string message) : Exception(message);

public class GlobalExceptionHandler : IExceptionHandler
{
    // TODO: inject ILogger<GlobalExceptionHandler> and IProblemDetailsService (constructor)
    public ValueTask<bool> TryHandleAsync(HttpContext http, Exception exception, CancellationToken ct)
    {
        // TODO: map the exception to 404 / 400 / 500 and write ProblemDetails
        return ValueTask.FromResult(false);
    }
}
