using Lab;
namespace LabChecks;

public class Checks
{
    static readonly Dictionary<string, string> Key = new() { ["X-Api-Key"] = "secret123" };

    [Check("/health is public and every response has X-Elapsed-Ms")]
    public async Task Timing()
    {
        await using var app = await LabCode.StartApp();
        var r = await app.Get("/health");
        Expect.Status(r, 200);
        var ms = r.Header("X-Elapsed-Ms");
        Expect.True(ms != null && int.TryParse(ms, out _), $"X-Elapsed-Ms header: expected a whole number, got {Expect.Show(ms)}.");
    }

    [Check("X-Request-Id is echoed back, or a new Guid is made")]
    public async Task RequestId()
    {
        await using var app = await LabCode.StartApp();
        var r = await app.Get("/health", new Dictionary<string, string> { ["X-Request-Id"] = "abc-123" });
        Expect.Equal("abc-123", r.Header("X-Request-Id"), "X-Request-Id when the request sends abc-123");
        var r2 = await app.Get("/health");
        Expect.True(Guid.TryParse(r2.Header("X-Request-Id"), out _), $"X-Request-Id without a request header: expected a new Guid, got {Expect.Show(r2.Header("X-Request-Id"))}.");
    }

    [Check("/admin without the right key is 401 and the endpoint does not run")]
    public async Task ApiKey()
    {
        await using var app = await LabCode.StartApp();
        var r = await app.Get("/admin/stats");
        Expect.Status(r, 401);
        Expect.Equal("Missing or wrong API key", r.Text, "body of the 401");
        Expect.Status(await app.Get("/admin/stats", new Dictionary<string, string> { ["X-Api-Key"] = "wrong" }), 401);
        var ok = await app.Get("/admin/stats", Key);
        Expect.Status(ok, 200);
        Expect.Equal("1", Expect.Str(Expect.Json(ok), "adminCalls"), "adminCalls after two blocked calls and one allowed call (the endpoint must not run for 401s)");
    }

    [Check("Order: the 401 response also has X-Elapsed-Ms and X-Request-Id")]
    public async Task Order()
    {
        await using var app = await LabCode.StartApp();
        var r = await app.Get("/admin/stats", new Dictionary<string, string> { ["X-Request-Id"] = "r-9" });
        Expect.Status(r, 401);
        Expect.True(r.Header("X-Elapsed-Ms") != null, "The 401 response has no X-Elapsed-Ms. Register the timing middleware BEFORE the API key check.");
        Expect.Equal("r-9", r.Header("X-Request-Id"), "X-Request-Id on the 401 response (register it before the API key check)");
    }
}
