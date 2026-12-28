using Lab;
namespace LabChecks;

public class Checks
{
    [Check("GET /jobs returns both jobs as a JSON array")]
    public async Task List()
    {
        await using var app = await LabCode.StartApp();
        var r = await app.Get("/jobs");
        Expect.Status(r, 200, "Map GET /jobs to a function that returns the list.");
        Expect.Equal(2, Expect.JsonArray(r).Count, "the items in GET /jobs");
    }

    [Check("GET /jobs/2 returns job 2")]
    public async Task GetOne()
    {
        await using var app = await LabCode.StartApp();
        var r = await app.Get("/jobs/2");
        Expect.Status(r, 200);
        var json = Expect.Json(r);
        Expect.Equal("2", Expect.Str(json, "id"), "the id");
        Expect.Equal("Globex", Expect.Str(json, "company"), "the company");
    }

    [Check("A missing job is 404, and /jobs/abc does not match")]
    public async Task Missing()
    {
        await using var app = await LabCode.StartApp();
        Expect.Status(await app.Get("/jobs/99"), 404, "Return Results.NotFound() when there is no such job.");
        Expect.Status(await app.Get("/jobs/abc"), 404, "Use the route constraint {id:int}, so /jobs/abc doesn't match.");
    }
}
