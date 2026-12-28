var builder = WebApplication.CreateBuilder(args);
builder.Services.AddProblemDetails();

var app = builder.Build();
app.UseStatusCodePages();

var accounts = new List<Account>();
var nextId = 1;

app.MapPost("/accounts", IResult (CreateAccount input) =>
{
    if (string.IsNullOrWhiteSpace(input.Email) || !input.Email.Contains('@'))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["email"] = ["Email is not valid."] });

    if (accounts.Any(a => a.Email.Equals(input.Email, StringComparison.OrdinalIgnoreCase)))
        return Results.Problem(title: "Email already registered", statusCode: StatusCodes.Status409Conflict,
            detail: $"{input.Email} already has an account.");

    var account = new Account(nextId++, input.Email);
    accounts.Add(account);
    return Results.Created($"/accounts/{account.Id}", account);
});

app.MapGet("/accounts/{id:int}", IResult (int id) =>
    accounts.FirstOrDefault(a => a.Id == id) is { } account
        ? Results.Ok(account)
        : Results.Problem(title: "Account not found", statusCode: StatusCodes.Status404NotFound));

app.Run();

record Account(int Id, string Email);
record CreateAccount(string Email);
