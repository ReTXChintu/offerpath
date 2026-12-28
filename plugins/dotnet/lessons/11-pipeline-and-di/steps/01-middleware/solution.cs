using System.Diagnostics;

var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

app.UseMiddleware<RequestTimingMiddleware>();

app.Use(async (context, next) =>
{
    var requestId = context.Request.Headers["X-Request-Id"].FirstOrDefault() ?? Guid.NewGuid().ToString();
    context.Response.Headers["X-Request-Id"] = requestId;
    await next(context);
});

app.Use(async (context, next) =>
{
    if (context.Request.Path.StartsWithSegments("/admin") && context.Request.Headers["X-Api-Key"] != "secret123")
    {
        context.Response.StatusCode = StatusCodes.Status401Unauthorized;
        await context.Response.WriteAsync("Missing or wrong API key");
        return; // short-circuit: the endpoint does not run
    }
    await next(context);
});

var adminCalls = 0;
app.MapGet("/health", () => "Healthy");
app.MapGet("/admin/stats", () => new { adminCalls = ++adminCalls });

app.Run();

public class RequestTimingMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context)
    {
        var sw = Stopwatch.StartNew();
        context.Response.OnStarting(() =>
        {
            context.Response.Headers["X-Elapsed-Ms"] = sw.ElapsedMilliseconds.ToString();
            return Task.CompletedTask;
        });
        await next(context);
    }
}
