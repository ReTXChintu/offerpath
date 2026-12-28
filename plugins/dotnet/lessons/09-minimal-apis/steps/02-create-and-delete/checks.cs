using Lab;
namespace LabChecks;

public class Checks
{
    [Check("POST /jobs returns 201 with a Location header and the new job")]
    public async Task Create()
    {
        await using var app = await LabCode.StartApp();
        var r = await app.Post("/jobs", new { title = "React Developer", company = "Acme" });
        Expect.Status(r, 201, "Return Results.Created(location, job).");
        Expect.Equal("/jobs/1", r.Header("Location"), "the Location header");
        var json = Expect.Json(r);
        Expect.Equal("1", Expect.Str(json, "id"), "the id of the first job");
        Expect.Equal("React Developer", Expect.Str(json, "title"), "the title");
    }

    [Check("Ids go up, and the new jobs are in GET /jobs")]
    public async Task Ids()
    {
        await using var app = await LabCode.StartApp();
        await app.Post("/jobs", new { title = "React Developer", company = "Acme" });
        var r2 = await app.Post("/jobs", new { title = "API Dev", company = "Globex" });
        Expect.Equal("2", Expect.Str(r2.Json, "id"), "the id of the second job");
        Expect.Equal(2, Expect.JsonArray(await app.Get("/jobs")).Count, "the items in GET /jobs after two POSTs");
    }

    [Check("DELETE /jobs/{id} returns 204, then 404")]
    public async Task Delete()
    {
        await using var app = await LabCode.StartApp();
        await app.Post("/jobs", new { title = "React Developer", company = "Acme" });
        Expect.Status(await app.Delete("/jobs/1"), 204);
        Expect.Status(await app.Get("/jobs/1"), 404, "The job should be gone after DELETE.");
        Expect.Status(await app.Delete("/jobs/1"), 404, "Deleting a job that isn't there is a 404.");
    }
}
