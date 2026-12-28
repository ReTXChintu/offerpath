using Microsoft.AspNetCore.Diagnostics;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();

var app = builder.Build();
app.UseExceptionHandler();

app.MapGet("/jobs/{id:int}", (int id, ILogger<Program> logger) =>
{
    if (id != 1) throw new NotFoundException($"Job {id} does not exist");
    logger.LogInformation("Fetched job {JobId}", id);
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

public class GlobalExceptionHandler(ILogger<GlobalExceptionHandler> logger, IProblemDetailsService problems) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext http, Exception exception, CancellationToken ct)
    {
        var (status, title) = exception switch
        {
            NotFoundException => (StatusCodes.Status404NotFound, "Not found"),
            ArgumentException => (StatusCodes.Status400BadRequest, "Bad request"),
            _ => (StatusCodes.Status500InternalServerError, "Something went wrong"),
        };

        if (status == StatusCodes.Status500InternalServerError)
            logger.LogError(exception, "Unhandled exception for {Path}", http.Request.Path);

        http.Response.StatusCode = status;
        return await problems.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = http,
            Exception = exception,
            ProblemDetails =
            {
                Status = status,
                Title = title,
                Detail = status == StatusCodes.Status500InternalServerError ? null : exception.Message,
            },
        });
    }
}
