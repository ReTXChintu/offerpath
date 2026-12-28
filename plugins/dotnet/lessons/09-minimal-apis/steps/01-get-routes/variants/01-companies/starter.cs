var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

var companies = new List<Company>
{
    new(1, "Acme", "Pune"),
    new(2, "Globex", "Bengaluru"),
    new(3, "Initech", "Hyderabad"),
};

// TODO: GET /companies and GET /companies/{id:int}

app.Run();

record Company(int Id, string Name, string City);
