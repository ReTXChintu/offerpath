using Lab;
namespace LabChecks;

public class Checks
{
    static void IsProblem(LabResponse r, int status, string? title = null)
    {
        Expect.Status(r, status);
        Expect.Equal("application/problem+json", r.ContentType, $"{r.Method} {r.Path}: the Content-Type", "Send it with Results.Problem or Results.ValidationProblem.");
        var json = Expect.Json(r);
        Expect.Equal(status.ToString(), Expect.Str(json, "status"), $"{r.Method} {r.Path}: \"status\" in the problem body");
        if (title != null) Expect.Equal(title, Expect.Str(json, "title"), $"{r.Method} {r.Path}: \"title\"");
    }

    [Check("POST /accounts creates an account: 201 + Location")]
    public async Task Create()
    {
        await using var app = await LabCode.StartApp();
        var r = await app.Post("/accounts", new { email = "asha@example.com" });
        Expect.Status(r, 201);
        Expect.Equal("/accounts/1", r.Header("Location"), "the Location header");
        Expect.Equal("asha@example.com", Expect.Str(Expect.Json(r), "email"), "the email");
    }

    [Check("A bad email gives 400 ValidationProblem with errors.email")]
    public async Task BadEmail()
    {
        await using var app = await LabCode.StartApp();
        var r = await app.Post("/accounts", new { email = "nope" });
        IsProblem(r, 400);
        var msg = Expect.Json(r)["errors"]?["email"]?[0]?.ToString();
        Expect.Equal("Email is not valid.", msg, "errors.email[0]");
    }

    [Check("A duplicate email (any case) gives 409 Problem")]
    public async Task Duplicate()
    {
        await using var app = await LabCode.StartApp();
        await app.Post("/accounts", new { email = "asha@example.com" });
        IsProblem(await app.Post("/accounts", new { email = "ASHA@example.com" }), 409, "Email already registered");
    }

    [Check("GET /accounts/{id}: 200, or 404 Problem")]
    public async Task Get()
    {
        await using var app = await LabCode.StartApp();
        await app.Post("/accounts", new { email = "asha@example.com" });
        Expect.Status(await app.Get("/accounts/1"), 200);
        IsProblem(await app.Get("/accounts/42"), 404, "Account not found");
    }

    [Check("An unknown route is 404 problem+json")]
    public async Task Unknown()
    {
        await using var app = await LabCode.StartApp();
        IsProblem(await app.Get("/no-such-route"), 404);
    }
}
