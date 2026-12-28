using Lab;
namespace LabChecks;

public class Checks
{
    static void Problem(LabResponse r, int status, string title)
    {
        Expect.Status(r, status);
        Expect.Equal("application/problem+json", r.ContentType, $"{r.Path}: Content-Type");
        Expect.Equal(title, Expect.Str(Expect.Json(r), "title"), $"{r.Path}: title");
    }

    [Check("NotFoundException → 404 ProblemDetails with the message as detail")]
    public async Task NotFound()
    {
        await using var app = await LabCode.StartApp();
        var r = await app.Get("/jobs/7");
        Problem(r, 404, "Not found");
        Expect.Equal("Job 7 does not exist", Expect.Str(r.Json, "detail"), "detail");
    }

    [Check("ArgumentException → 400 ProblemDetails")]
    public async Task BadRequest()
    {
        await using var app = await LabCode.StartApp();
        var r = await app.Get("/search?page=0");
        Problem(r, 400, "Bad request");
        Expect.Equal("Page must be 1 or more", Expect.Str(r.Json, "detail"), "detail");
    }

    [Check("Other exceptions → 500 without leaking the message, and an Error log with the exception")]
    public async Task ServerError()
    {
        await using var app = await LabCode.StartApp();
        var r = await app.Get("/boom");
        Problem(r, 500, "Something went wrong");
        Expect.True(!r.Text.Contains("password", StringComparison.OrdinalIgnoreCase) && !r.Text.Contains("DB connection"),
            $"The 500 response leaks the exception message: {r.Short(200)}");
        var errors = app.Logs.All.Where(l => l.Level == LogLevel.Error && !l.Category.StartsWith("Microsoft.")).ToList();
        Expect.True(errors.Count > 0, "Log the 500 with logger.LogError(...) in your handler.");
        Expect.True(errors.Any(l => l.Exception is InvalidOperationException), "Pass the exception to LogError: logger.LogError(exception, \"...\", ...).");
    }

    [Check("GET /jobs/1 logs \"Fetched job {JobId}\" with a structured JobId")]
    public async Task Structured()
    {
        await using var app = await LabCode.StartApp();
        Expect.Status(await app.Get("/jobs/1"), 200);
        var entry = app.Logs.All.FirstOrDefault(l => l.Level == LogLevel.Information && l.Message.Contains("Fetched job"));
        Expect.True(entry != null, "No Information log containing \"Fetched job\". Inject ILogger<Program> and call LogInformation.");
        var prop = entry!.State.FirstOrDefault(kv => kv.Key == "JobId");
        Expect.True(prop.Key == "JobId", $"The log has no structured JobId property. Use the template \"Fetched job {{JobId}}\" with id as an argument, not $\"...\". Message was: {entry.Message}");
        Expect.Equal("1", prop.Value?.ToString(), "JobId value");
    }
}
