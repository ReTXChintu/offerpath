using Lab;
namespace LabChecks;

public class Checks
{
    static object Valid(string name = "Asha", string email = "asha@example.com", int years = 3, string[]? skills = null) =>
        new { name, email, yearsOfExperience = years, skills = skills ?? new[] { "react", "node" } };

    [Check("A valid candidate is created (201)")]
    public async Task Create()
    {
        await using var app = await LabCode.StartApp();
        var r = await app.Post("/api/candidates", Valid());
        Expect.Status(r, 201);
        Expect.Status(await app.Get("/api/candidates/1"), 200);
    }

    [Check("A bad name or email is a 400 with an error for that field")]
    public async Task NameEmail()
    {
        await using var app = await LabCode.StartApp();
        await Bad(app, Valid(name: "A"), "Name", "A 1-letter name");
        await Bad(app, Valid(name: new string('x', 101)), "Name", "A 101-letter name");
        await Bad(app, Valid(email: "not-an-email"), "Email", "The email \"not-an-email\"");
    }

    [Check("Bad years or too many skills are a 400, and nothing is saved")]
    public async Task YearsSkills()
    {
        await using var app = await LabCode.StartApp();
        await Bad(app, Valid(years: 51), "YearsOfExperience", "51 years of experience");
        await Bad(app, Valid(years: -1), "YearsOfExperience", "-1 years of experience");
        await Bad(app, Valid(skills: Enumerable.Range(1, 11).Select(i => "s" + i).ToArray()), "Skills", "11 skills");
        Expect.Status(await app.Get("/api/candidates/1"), 404, "Invalid requests must not save a candidate.");
    }

    static async Task Bad(LabApp app, object body, string field, string what)
    {
        var r = await app.Post("/api/candidates", body);
        Expect.Status(r, 400, $"{what} must be rejected. Add a validation attribute.");
        var errors = Expect.Json(r)["errors"];
        Expect.True(errors?[field] != null, $"{what}: expected an error for \"{field}\" in errors, got {errors?.ToJsonString()}.");
    }

    [Check("Search filters by skill (ignoring case) and minYears")]
    public async Task Search()
    {
        await using var app = await LabCode.StartApp();
        await app.Post("/api/candidates", Valid("Asha", "a@x.io", 3, new[] { "React", "Node" }));
        await app.Post("/api/candidates", Valid("Ravi", "r@x.io", 1, new[] { "react" }));
        await app.Post("/api/candidates", Valid("Meera", "m@x.io", 6, new[] { "C#" }));
        string Names(LabResponse r) => string.Join(",", Expect.JsonArray(r).Select(x => Expect.Str(x, "name")));
        var s1 = await app.Get("/api/candidates/search?skill=react&minYears=2");
        Expect.Status(s1, 200, "Add an action with [HttpGet(\"search\")].");
        Expect.Equal("Asha", Names(s1), "the names for ?skill=react&minYears=2");
        Expect.Equal("Asha,Ravi", Names(await app.Get("/api/candidates/search?skill=REACT")), "the names for ?skill=REACT");
        Expect.Equal("Asha,Meera", Names(await app.Get("/api/candidates/search?minYears=3")), "the names for ?minYears=3");
        Expect.Status(await app.Get("/api/candidates/search?minYears=abc"), 400, "A query value that is not a number is a 400 (automatic with an int parameter).");
    }

    [Check("GET /api/whoami reads the X-User header")]
    public async Task WhoAmI()
    {
        await using var app = await LabCode.StartApp();
        var r = await app.Get("/api/whoami", new Dictionary<string, string> { ["X-User"] = "asha" });
        Expect.Status(r, 200);
        Expect.Equal("asha", Expect.Str(Expect.Json(r), "user"), "user with X-User: asha");
        Expect.Equal("anonymous", Expect.Str((await app.Get("/api/whoami")).Json, "user"), "user without the header");
    }
}
