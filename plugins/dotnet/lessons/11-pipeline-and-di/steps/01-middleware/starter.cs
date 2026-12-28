using System.Diagnostics;

var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

// TODO 1: timing middleware (class below)
// TODO 2: correlation id (X-Request-Id)
// TODO 3: API key check for /admin

var adminCalls = 0;
app.MapGet("/health", () => "Healthy");
app.MapGet("/admin/stats", () => new { adminCalls = ++adminCalls });

app.Run();

public class RequestTimingMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context)
    {
        // TODO: measure with a Stopwatch and add X-Elapsed-Ms using context.Response.OnStarting(...)
        await next(context);
    }
}
