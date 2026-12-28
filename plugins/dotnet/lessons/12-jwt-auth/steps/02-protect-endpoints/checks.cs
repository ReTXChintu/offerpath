using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Lab;
using Microsoft.IdentityModel.Tokens;
namespace LabChecks;

public class Checks
{
    static Dictionary<string, string> Bearer(string token) => new() { ["Authorization"] = "Bearer " + token };

    static async Task<string> Login(LabApp app, string user, string pass)
    {
        var r = await app.Post("/login", new { username = user, password = pass });
        Expect.Status(r, 200, $"Login as {user} should work.");
        var token = Expect.Str(Expect.Json(r), "token");
        Expect.True(!string.IsNullOrEmpty(token) && token!.Split('.').Length == 3, $"/login must return {{ \"token\": \"<jwt>\" }} with a real JWT (three parts). Got {r.Short(120)}");
        return token!;
    }

    static string MakeToken(string keyText, string issuer, string audience, DateTime expires, string role = "admin")
    {
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(keyText));
        var t = new JwtSecurityToken(issuer, audience, new[] { new Claim(ClaimTypes.Name, "mallory"), new Claim(ClaimTypes.Role, role) },
            notBefore: expires.AddHours(-2), expires: expires, signingCredentials: new SigningCredentials(key, SecurityAlgorithms.HmacSha256));
        return new JwtSecurityTokenHandler().WriteToken(t);
    }

    [Check("GET /me: 401 without a token, name and role with one")]
    public async Task Me()
    {
        await using var app = await LabCode.StartApp();
        Expect.Status(await app.Get("/me"), 401, "Protect /me with .RequireAuthorization() (and add the JWT bearer setup).");
        var token = await Login(app, "asha", "pass123");
        var r = await app.Get("/me", Bearer(token));
        Expect.Status(r, 200);
        Expect.Equal("asha", Expect.Str(Expect.Json(r), "name"), "name");
        Expect.Equal("user", Expect.Str(r.Json, "role"), "role");
        Expect.Status(await app.Get("/public"), 200, "/public must stay open.");
    }

    [Check("GET /admin/stats: 401 anonymous, 403 for a user, 200 for an admin")]
    public async Task Admin()
    {
        await using var app = await LabCode.StartApp();
        Expect.Status(await app.Get("/admin/stats"), 401);
        Expect.Status(await app.Get("/admin/stats", Bearer(await Login(app, "asha", "pass123"))), 403, "A logged-in user without the admin role gets 403 Forbidden. Use the \"AdminOnly\" policy.");
        var r = await app.Get("/admin/stats", Bearer(await Login(app, "ravi", "admin123")));
        Expect.Status(r, 200);
        Expect.Equal("2", Expect.Str(Expect.Json(r), "users"), "users");
    }

    [Check("Forged, expired and wrong-audience tokens are rejected (401)")]
    public async Task Rejects()
    {
        await using var app = await LabCode.StartApp();
        var config = app.Services.GetRequiredService<IConfiguration>();
        var realKey = config["Jwt:Key"]!;
        var forged = MakeToken("some-other-key-that-an-attacker-made-up-123456", "jobs-lab", "jobs-lab-react", DateTime.UtcNow.AddMinutes(10));
        Expect.Status(await app.Get("/admin/stats", Bearer(forged)), 401, "A token signed with another key must be rejected (validate the signing key).");
        var expired = MakeToken(realKey, "jobs-lab", "jobs-lab-react", DateTime.UtcNow.AddMinutes(-10));
        Expect.Status(await app.Get("/admin/stats", Bearer(expired)), 401, "An expired token must be rejected (ValidateLifetime).");
        var wrongAudience = MakeToken(realKey, "jobs-lab", "another-app", DateTime.UtcNow.AddMinutes(10));
        Expect.Status(await app.Get("/admin/stats", Bearer(wrongAudience)), 401, "A token for another audience must be rejected (ValidateAudience).");
        var wrongIssuer = MakeToken(realKey, "evil-issuer", "jobs-lab-react", DateTime.UtcNow.AddMinutes(10));
        Expect.Status(await app.Get("/admin/stats", Bearer(wrongIssuer)), 401, "A token from another issuer must be rejected (ValidateIssuer).");
    }
}
