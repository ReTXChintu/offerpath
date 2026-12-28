// The API under test (a normal minimal API Program.cs).
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddProblemDetails();
builder.Services.AddSingleton<JobStore>();
var app = builder.Build();

app.MapGet("/api/jobs", (JobStore store) => store.All());

app.MapGet("/api/jobs/{id:int}", (int id, JobStore store) =>
    store.Find(id) is { } job ? Results.Ok(job) : Results.NotFound());

app.MapPost("/api/jobs", (CreateJob input, JobStore store) =>
{
    if (string.IsNullOrWhiteSpace(input.Title))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["title"] = ["Title is required."] });
    var job = new Job(store.NextId(), input.Title, input.Company);
    store.Add(job);
    return Results.Created($"/api/jobs/{job.Id}", job);
});

app.MapDelete("/api/jobs/{id:int}", (int id, JobStore store) =>
    store.Remove(id) ? Results.NoContent() : Results.NotFound());

app.Run();

public record Job(int Id, string Title, string Company);
public record CreateJob(string Title, string Company);

public class JobStore
{
    private readonly Dictionary<int, Job> _jobs = new();
    private int _next;
    public int NextId() => Interlocked.Increment(ref _next);
    public IEnumerable<Job> All() { lock (_jobs) return _jobs.Values.OrderBy(j => j.Id).ToList(); }
    public Job? Find(int id) { lock (_jobs) return _jobs.GetValueOrDefault(id); }
    public void Add(Job job) { lock (_jobs) _jobs[job.Id] = job; }
    public bool Contains(int id) { lock (_jobs) return _jobs.ContainsKey(id); }
    public bool Remove(int id) { lock (_jobs) return _jobs.Remove(id); }
}

// Makes the generated Program class public so tests can use WebApplicationFactory<Program>.
public partial class Program { }
