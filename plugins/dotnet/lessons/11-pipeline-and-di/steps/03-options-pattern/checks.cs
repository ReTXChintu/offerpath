using Lab;
namespace LabChecks;

public class Checks
{
    static Action<IWebHostBuilder> Override(Dictionary<string, string?> values) =>
        b => b.ConfigureAppConfiguration((_, c) => c.AddInMemoryCollection(values));

    [Check("GET /settings returns the values from appsettings.json")]
    public async Task Settings()
    {
        await using var app = await LabCode.StartApp();
        var r = await app.Get("/settings");
        Expect.Status(r, 200, "Add app.MapGet(\"/settings\", (IOptions<JobBoardOptions> o) => ...).");
        var j = Expect.Json(r);
        Expect.Equal("Jobs Lab", Expect.Str(j, "siteName"), "siteName (from appsettings.json)");
        Expect.Equal("25", Expect.Str(j, "pageSize"), "pageSize (from appsettings.json)");
        Expect.Equal("help@jobslab.dev", Expect.Str(j, "supportEmail"), "supportEmail (from appsettings.json)");
    }

    [Check("An override (like the env var JobBoard__PageSize=50) wins over appsettings.json")]
    public async Task OverrideWins()
    {
        await using var app = await LabCode.StartApp(Override(new() { ["JobBoard:PageSize"] = "50" }));
        Expect.Equal("50", Expect.Str(Expect.Json(await app.Get("/settings")), "pageSize"), "pageSize with an override of 50 (bind the options from configuration, don't hard-code)");
    }

    [Check("Invalid settings stop the app at startup (ValidateOnStart)")]
    public async Task Validation()
    {
        foreach (var (key, value, what) in new[]
        {
            ("JobBoard:PageSize", "0", "PageSize = 0"),
            ("JobBoard:PageSize", "101", "PageSize = 101"),
            ("JobBoard:SupportEmail", "not-an-email", "SupportEmail = not-an-email"),
            ("JobBoard:SiteName", "", "an empty SiteName"),
        })
        {
            try
            {
                await using var app = await LabCode.StartApp(Override(new() { [key] = value }));
                Expect.Fail($"With {what} the app started anyway. Add validation attributes, ValidateDataAnnotations() and ValidateOnStart().");
            }
            catch (LabException ex)
            {
                Expect.Contains(ex.Message, "Options", $"startup error for {what}");
            }
        }
    }
}
