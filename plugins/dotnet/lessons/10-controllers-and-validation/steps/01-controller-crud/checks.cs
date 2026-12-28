using System.Reflection;
using Lab;
using Microsoft.AspNetCore.Mvc;
namespace LabChecks;

public class Checks
{
    [Check("JobsController is an [ApiController] that extends ControllerBase")]
    public void Shape()
    {
        var t = LabCode.Type("JobsController");
        Expect.True(typeof(ControllerBase).IsAssignableFrom(t), "JobsController must extend ControllerBase.");
        Expect.True(t.GetCustomAttribute<ApiControllerAttribute>() != null, "Add [ApiController] to JobsController.");
    }

    [Check("POST /api/jobs returns 201 with Location, and the data stays between requests")]
    public async Task Create()
    {
        await using var app = await LabCode.StartApp();
        var r = await app.Post("/api/jobs", new { title = ".NET Developer", company = "Globex" });
        Expect.Status(r, 201, "Did you call AddControllers() and MapControllers()? Return CreatedAtAction(...).");
        Expect.Contains(r.Header("Location"), "/api/jobs/1", "the Location header");
        Expect.Equal(".NET Developer", Expect.Str(Expect.Json(r), "title"), "the title in the response");
        var list = await app.Get("/api/jobs");
        Expect.Status(list, 200);
        Expect.Equal(1, Expect.JsonArray(list).Count, "jobs in GET /api/jobs after one POST", "Register JobStore as a SINGLETON, so its data lives between requests.");
    }

    [Check("GET /api/jobs/{id} returns 200 or 404")]
    public async Task GetOne()
    {
        await using var app = await LabCode.StartApp();
        await app.Post("/api/jobs", new { title = "A", company = "B" });
        var r = await app.Get("/api/jobs/1");
        Expect.Status(r, 200);
        Expect.Equal("B", Expect.Str(Expect.Json(r), "company"), "the company");
        Expect.Status(await app.Get("/api/jobs/42"), 404);
    }

    [Check("PUT /api/jobs/{id} updates (204) or returns 404")]
    public async Task Update()
    {
        await using var app = await LabCode.StartApp();
        await app.Post("/api/jobs", new { title = "A", company = "B" });
        Expect.Status(await app.Put("/api/jobs/1", new { title = "Senior A", company = "B" }), 204);
        Expect.Equal("Senior A", Expect.Str((await app.Get("/api/jobs/1")).Json, "title"), "the title after PUT");
        Expect.Status(await app.Put("/api/jobs/7", new { title = "X", company = "Y" }), 404);
    }

    [Check("DELETE /api/jobs/{id} returns 204, then 404")]
    public async Task Delete()
    {
        await using var app = await LabCode.StartApp();
        await app.Post("/api/jobs", new { title = "A", company = "B" });
        Expect.Status(await app.Delete("/api/jobs/1"), 204);
        Expect.Status(await app.Delete("/api/jobs/1"), 404);
    }
}
