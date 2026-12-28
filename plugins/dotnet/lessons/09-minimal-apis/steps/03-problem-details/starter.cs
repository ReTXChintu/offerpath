var builder = WebApplication.CreateBuilder(args);
// TODO: AddProblemDetails

var app = builder.Build();
// TODO: UseStatusCodePages

var accounts = new List<Account>();
var nextId = 1;

app.MapPost("/accounts", (CreateAccount input) =>
{
    // TODO: 400 ValidationProblem, 409 Problem, 201 Created
    var account = new Account(nextId++, input.Email);
    accounts.Add(account);
    return Results.Ok(account);
});

// TODO: GET /accounts/{id:int}: 200, or a 404 Problem "Account not found"

app.Run();

record Account(int Id, string Email);
record CreateAccount(string Email);
