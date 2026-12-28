var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

var jobs = new List<Job>
{
    new(1, "React Developer", "Acme"),
    new(2, ".NET Developer", "Globex"),
};

app.MapGet("/", () => "Jobs API is running");

app.MapGet("/jobs", () => jobs);

app.MapGet("/jobs/{id:int}", (int id) =>
    jobs.FirstOrDefault(j => j.Id == id) is { } job ? Results.Ok(job) : Results.NotFound());

app.Run();

record Job(int Id, string Title, string Company);
