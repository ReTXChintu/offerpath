var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

var jobs = new List<Job>
{
    new(1, "React Developer", "Acme"),
    new(2, ".NET Developer", "Globex"),
};

app.MapGet("/", () => "Jobs API is running");

// TODO: GET /jobs and GET /jobs/{id:int}

app.Run();

record Job(int Id, string Title, string Company);
