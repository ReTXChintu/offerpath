using Lab;
namespace LabChecks;

public class Checks
{
    [Check("GET /companies returns the three companies")]
    public async Task List()
    {
        await using var app = await LabCode.StartApp();
        var r = await app.Get("/companies");
        Expect.Status(r, 200, "Map GET /companies to a function that returns the list.");
        Expect.Equal(3, Expect.JsonArray(r).Count, "the items in GET /companies");
    }

    [Check("GET /companies/3 returns Initech")]
    public async Task GetOne()
    {
        await using var app = await LabCode.StartApp();
        var r = await app.Get("/companies/3");
        Expect.Status(r, 200);
        Expect.Equal("Initech", Expect.Str(Expect.Json(r), "name"), "the name");
    }

    [Check("A missing company is 404, and /companies/acme does not match")]
    public async Task Missing()
    {
        await using var app = await LabCode.StartApp();
        Expect.Status(await app.Get("/companies/42"), 404, "Return Results.NotFound() when there is no such company.");
        Expect.Status(await app.Get("/companies/acme"), 404, "Use the route constraint {id:int}.");
    }
}
