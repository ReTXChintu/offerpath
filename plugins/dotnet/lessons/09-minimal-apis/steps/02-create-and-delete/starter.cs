var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

var jobs = new List<Job>();
var nextId = 1;

app.MapGet("/jobs", () => jobs);

app.MapGet("/jobs/{id:int}", (int id) =>
    jobs.FirstOrDefault(j => j.Id == id) is { } job ? Results.Ok(job) : Results.NotFound());

// TODO: POST /jobs (201 + Location) and DELETE /jobs/{id:int} (204 or 404)

app.Run();

record Job(int Id, string Title, string Company);
record CreateJob(string Title, string Company);
