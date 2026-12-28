using Lab;
namespace LabChecks;

public class Checks
{
    [Check("/ids: the audit service sees the CURRENT request's context")]
    public async Task Ids()
    {
        await using var app = await LabCode.StartApp();
        var a = Expect.Json(await app.Get("/ids"));
        var b = Expect.Json(await app.Get("/ids"));
        Expect.True(Expect.Str(a, "requestId") == Expect.Str(a, "auditRequestId"),
            $"Within one request requestId and auditRequestId must be the same. Got {a.ToJsonString()}.");
        Expect.True(Expect.Str(a, "requestId") != Expect.Str(b, "requestId"),
            "requestId must be different for each request (RequestContext should be scoped).");
        Expect.True(Expect.Str(b, "requestId") == Expect.Str(b, "auditRequestId"),
            $"Second request: auditRequestId is still {Expect.Str(b, "auditRequestId")}, the id from the FIRST request. A singleton AuditService captured the first scoped RequestContext (captive dependency).");
    }

    [Check("/visits counts across requests")]
    public async Task Visits()
    {
        await using var app = await LabCode.StartApp();
        var counts = new List<string?>();
        for (var i = 0; i < 3; i++) counts.Add(Expect.Str(Expect.Json(await app.Get("/visits")), "visits"));
        Expect.Seq(new[] { "1", "2", "3" }, counts, "visits for 3 calls", "VisitCounter must live for the whole app.");
    }

    [Check("/transient gets two different Helper instances")]
    public async Task Transient()
    {
        await using var app = await LabCode.StartApp();
        var j = Expect.Json(await app.Get("/transient"));
        Expect.True(Expect.Str(j, "a") != Expect.Str(j, "b"), $"a and b must be different instances, got {j.ToJsonString()}. Helper should be transient.");
    }

    [Check("The app starts in Development (scope validation passes)")]
    public async Task DevStart()
    {
        try
        {
            await using var app = await LabCode.StartApp(environment: "Development");
            Expect.Status(await app.Get("/ids"), 200);
        }
        catch (LabException ex)
        {
            Expect.Fail("In Development the app does not start:\n" + ex.Message);
        }
    }
}
