using Lab;
namespace LabChecks;

public class Checks
{
    static async Task<LabResponse> Patch(LabApp app, int id, string status) =>
        await app.Patch($"/api/applications/{id}/status", new { status });

    [Check("A missing application is 404")]
    public async Task Missing()
    {
        await using var app = await LabCode.StartApp();
        Expect.Status(await Patch(app, 99, "Applied"), 404, "Map PATCH /api/applications/{id:int}/status, and return NotFound when FindAsync finds nothing.");
    }

    [Check("A forbidden move is 409 ProblemDetails")]
    public async Task Forbidden()
    {
        await using var app = await LabCode.StartApp();
        var r = await Patch(app, 3, "Interview");
        Expect.Status(r, 409, "Wishlist to Interview is not allowed: ask StatusRules.CanMove.");
        Expect.Equal("application/problem+json", r.ContentType, "the Content-Type", "Send it with Results.Problem.");
        var json = Expect.Json(r);
        Expect.Equal("Status change not allowed", Expect.Str(json, "title"), "the title");
        Expect.Equal("Cannot move from Wishlist to Interview.", Expect.Str(json, "detail"), "the detail");
        Expect.Equal("Wishlist", Expect.Str((await app.Get("/api/applications/3")).Json, "status"), "the status after a refused move (must not change)");
    }

    [Check("An allowed move is 204 and saved")]
    public async Task Allowed()
    {
        await using var app = await LabCode.StartApp();
        Expect.Status(await Patch(app, 2, "Offer"), 204);
        Expect.Equal("Offer", Expect.Str((await app.Get("/api/applications/2")).Json, "status"), "Globex's status after the move", "Change the tracked entity and call SaveChangesAsync.");
    }

    [Check("Moving to Applied sets AppliedOn to today, only when it is empty")]
    public async Task AppliedOn()
    {
        await using var app = await LabCode.StartApp();
        Expect.Status(await Patch(app, 3, "Applied"), 204);
        var today = DateOnly.FromDateTime(DateTime.UtcNow).ToString("yyyy-MM-dd");
        Expect.Equal(today, Expect.Str((await app.Get("/api/applications/3")).Json, "appliedOn"), "Initech's appliedOn after moving to Applied");
        Expect.Status(await Patch(app, 1, "Applied"), 204);
        Expect.Equal("2026-12-01", Expect.Str((await app.Get("/api/applications/1")).Json, "appliedOn"), "Acme's appliedOn (it had a date already: keep it)");
    }
}
