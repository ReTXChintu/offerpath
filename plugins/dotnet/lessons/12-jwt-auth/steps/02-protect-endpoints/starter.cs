using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);
var jwt = builder.Configuration.GetSection("Jwt");
var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt["Key"]!));

// TODO: AddAuthentication(...).AddJwtBearer(...) and AddAuthorization with an "AdminOnly" policy

var app = builder.Build();
// TODO: UseAuthentication and UseAuthorization

// Demo users. In real life: a database with hashed passwords.
var users = new Dictionary<string, (string Password, string Role)>
{
    ["asha"] = ("pass123", "user"),
    ["ravi"] = ("admin123", "admin"),
};

app.MapPost("/login", (LoginRequest input) =>
{
    if (!users.TryGetValue(input.Username, out var user) || user.Password != input.Password)
        return Results.Unauthorized();

    var claims = new[]
    {
        new Claim(ClaimTypes.Name, input.Username),
        new Claim(ClaimTypes.Role, user.Role),
    };
    var token = new JwtSecurityToken(
        issuer: jwt["Issuer"],
        audience: jwt["Audience"],
        claims: claims,
        expires: DateTime.UtcNow.AddMinutes(30),
        signingCredentials: new SigningCredentials(key, SecurityAlgorithms.HmacSha256));
    return Results.Ok(new { token = new JwtSecurityTokenHandler().WriteToken(token) });
});

app.MapGet("/me", (ClaimsPrincipal user) =>
    new { name = user.Identity?.Name, role = user.FindFirstValue(ClaimTypes.Role) }); // TODO: any logged-in user

app.MapGet("/admin/stats", () => new { users = users.Count });                     // TODO: AdminOnly

app.MapGet("/public", () => "Anyone can see this");

app.Run();

record LoginRequest(string Username, string Password);
