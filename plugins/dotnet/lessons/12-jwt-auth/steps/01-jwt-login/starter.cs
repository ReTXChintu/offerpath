using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);
var jwt = builder.Configuration.GetSection("Jwt");
var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt["Key"]!));

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options => options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidIssuer = jwt["Issuer"],
        ValidateAudience = true,
        ValidAudience = jwt["Audience"],
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = key,
        ValidateLifetime = true,
        ClockSkew = TimeSpan.FromSeconds(30),
    });
builder.Services.AddAuthorization(options =>
    options.AddPolicy("AdminOnly", policy => policy.RequireRole("admin")));

var app = builder.Build();
app.UseAuthentication();
app.UseAuthorization();

// Demo users. In real life: a database with hashed passwords.
var users = new Dictionary<string, (string Password, string Role)>
{
    ["asha"] = ("pass123", "user"),
    ["ravi"] = ("admin123", "admin"),
};

app.MapPost("/login", (LoginRequest input) =>
{
    // TODO: 401 for a wrong user or password; otherwise create and return a signed token
    return Results.Ok(new { token = "" });
});

app.MapGet("/me", (ClaimsPrincipal user) =>
    new { name = user.Identity?.Name, role = user.FindFirstValue(ClaimTypes.Role) })
    .RequireAuthorization();

app.MapGet("/admin/stats", () => new { users = users.Count })
    .RequireAuthorization("AdminOnly");

app.MapGet("/public", () => "Anyone can see this");

app.Run();

record LoginRequest(string Username, string Password);
