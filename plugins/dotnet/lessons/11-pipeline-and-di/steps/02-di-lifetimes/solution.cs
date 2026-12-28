var builder = WebApplication.CreateBuilder(args);

builder.Services.AddScoped<RequestContext>();     // one per request
builder.Services.AddScoped<AuditService>();       // uses a scoped service, so scoped too
builder.Services.AddSingleton<VisitCounter>();    // one for the whole app
builder.Services.AddTransient<Helper>();          // new for every injection

var app = builder.Build();

app.MapGet("/ids", (RequestContext ctx, AuditService audit) =>
    new { requestId = ctx.Id, auditRequestId = audit.CurrentRequestId });

app.MapGet("/visits", (VisitCounter counter) => new { visits = counter.Increment() });

app.MapGet("/transient", (Helper a, Helper b) => new { a = a.Id, b = b.Id });

app.Run();

// Holds data about the current HTTP request.
public class RequestContext
{
    public Guid Id { get; } = Guid.NewGuid();
}

// Writes audit entries for the current request.
public class AuditService(RequestContext requestContext)
{
    public Guid CurrentRequestId => requestContext.Id;
}

// Counts visits since the app started.
public class VisitCounter
{
    private int _count;
    public int Increment() => Interlocked.Increment(ref _count);
}

public class Helper
{
    public Guid Id { get; } = Guid.NewGuid();
}
