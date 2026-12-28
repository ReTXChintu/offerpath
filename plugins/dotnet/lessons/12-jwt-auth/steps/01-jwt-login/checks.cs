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

    [Check("POST /login: 401 for a wrong password, a token for the right one")]
    public async Task LoginWorks()
    {
        await using var app = await LabCode.StartApp();
        Expect.Status(await app.Post("/login", new { username = "asha", password = "nope" }), 401);
        Expect.Status(await app.Post("/login", new { username = "who", password = "pass123" }), 401);
        var token = await Login(app, "asha", "pass123");
        var parsed = new JwtSecurityTokenHandler().ReadJwtToken(token);
        Expect.Equal("jobs-lab", parsed.Issuer, "token issuer");
        Expect.Contains(string.Join(",", parsed.Audiences), "jobs-lab-react", "token audience");
        var minutes = (parsed.ValidTo - DateTime.UtcNow).TotalMinutes;
        Expect.True(minutes > 25 && minutes < 35, $"The token should expire in about 30 minutes, but expires in {minutes:F0} minutes.");
    }

    [Check("The token carries the name and role claims")]
    public async Task Claims()
    {
        await using var app = await LabCode.StartApp();
        var token = await Login(app, "ravi", "admin123");
        var parsed = new JwtSecurityTokenHandler().ReadJwtToken(token);
        Expect.Equal("HS256", parsed.Header.Alg, "the token's algorithm");
        Expect.Equal("ravi", parsed.Claims.FirstOrDefault(c => c.Type == ClaimTypes.Name || c.Type == "unique_name")?.Value, "the name claim");
        Expect.Equal("admin", parsed.Claims.FirstOrDefault(c => c.Type == ClaimTypes.Role || c.Type == "role")?.Value, "the role claim");
        var r = await app.Get("/admin/stats", Bearer(token));
        Expect.Status(r, 200, "The API refused your token: sign it with the key, issuer and audience from the settings.");
    }
}
