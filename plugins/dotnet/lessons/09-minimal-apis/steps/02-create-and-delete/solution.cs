var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

var jobs = new List<Job>();
var nextId = 1;

app.MapGet("/jobs", () => jobs);

app.MapGet("/jobs/{id:int}", (int id) =>
    jobs.FirstOrDefault(j => j.Id == id) is { } job ? Results.Ok(job) : Results.NotFound());

app.MapPost("/jobs", (CreateJob input) =>
{
    var job = new Job(nextId++, input.Title, input.Company);
    jobs.Add(job);
    return Results.Created($"/jobs/{job.Id}", job);
});

app.MapDelete("/jobs/{id:int}", (int id) =>
    jobs.RemoveAll(j => j.Id == id) > 0 ? Results.NoContent() : Results.NotFound());

app.Run();

record Job(int Id, string Title, string Company);
record CreateJob(string Title, string Company);
