var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

var companies = new List<Company>
{
    new(1, "Acme", "Pune"),
    new(2, "Globex", "Bengaluru"),
    new(3, "Initech", "Hyderabad"),
};

app.MapGet("/companies", () => companies);

app.MapGet("/companies/{id:int}", (int id) =>
    companies.FirstOrDefault(c => c.Id == id) is { } company ? Results.Ok(company) : Results.NotFound());

app.Run();

record Company(int Id, string Name, string City);
