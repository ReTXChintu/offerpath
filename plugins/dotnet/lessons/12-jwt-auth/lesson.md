---
id: jwt-auth
title: JWT authentication and authorization
order: 12
minutes: 14
interviewWeight: 3
topics: [asp.net core, jwt, authentication, authorization, bearer token, claims, roles, policies, authorize]
---

## step jwt-login
title: Issue a signed JWT
kind: code
lang: csharp
check: lib
minutes: 6

### concept
A **JWT** is three base64url parts, `header.payload.signature`. The payload holds **claims** (who the user is, their role, when the token expires); the signature proves the server made it. Anyone can **read** a JWT, so it never holds secrets; nobody can **change** it without the signing key.

Making one in .NET (`System.IdentityModel.Tokens.Jwt`):

```csharp
var claims = new[] { new Claim(ClaimTypes.Name, "asha"), new Claim(ClaimTypes.Role, "user") };
var token = new JwtSecurityToken(
    issuer: "my-api", audience: "my-frontend", claims: claims,
    expires: DateTime.UtcNow.AddMinutes(30),
    signingCredentials: new SigningCredentials(key, SecurityAlgorithms.HmacSha256));
string text = new JwtSecurityTokenHandler().WriteToken(token);
```

`key` is a `SymmetricSecurityKey` made from the secret's bytes (HS256: one shared secret). With several services, RS256 (a private key signs, a public key checks) is better. In this step the authentication setup and the protected endpoints are ready; settings come from the given `appsettings.json` (`Jwt:Key`, `Jwt:Issuer`, `Jwt:Audience`).

### interview
A JWT is a signed set of claims: header, payload and signature, base64url encoded. The server signs it at login with a secret or a private key, and later checks the signature, issuer, audience and expiry on each request, so it doesn't need a session store. Anyone can decode the payload, so I never put secrets in it, I keep access tokens short-lived, and I use refresh tokens to get new ones.

### task
`POST /login` with `{ username, password }`:

- a wrong user or password → **401**;
- otherwise → `{ "token": "..." }`: a JWT signed with HS256 using `key`, with the configured issuer and audience, an expiry 30 minutes from now, and the claims `ClaimTypes.Name` (the user name) and `ClaimTypes.Role` (the user's role).

### hints
1. TryGetValue on the users dictionary finds the user; compare the password and return Results.Unauthorized when either check fails.
2. Make an array of two claims, then a JwtSecurityToken with the issuer and audience from the jwt section, the claims, an expiry in UTC and signing credentials made from the key with HMAC SHA-256.
3. JwtSecurityTokenHandler's WriteToken turns the token into the text you return inside an object with a token property.

## step protect-endpoints
title: "[Authorize], roles and policies"
kind: code
lang: csharp
check: lib
minutes: 7

### concept
**Authentication** answers "who are you?" (reads and checks the token, sets `HttpContext.User`). **Authorization** answers "may you do this?" (policies, roles). A missing or bad token is **401 Unauthorized**; a valid token without the right role is **403 Forbidden**.

```csharp
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(o => o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true, ValidIssuer = "...",
        ValidateAudience = true, ValidAudience = "...",
        ValidateIssuerSigningKey = true, IssuerSigningKey = key,
        ValidateLifetime = true,
    });
builder.Services.AddAuthorization(o => o.AddPolicy("CanEdit", p => p.RequireClaim("scope", "edit")));

app.UseAuthentication();    // before UseAuthorization
app.UseAuthorization();

app.MapGet("/me", ...).RequireAuthorization();            // any logged-in user
app.MapDelete("/x", ...).RequireAuthorization("CanEdit"); // a policy
```

On controllers the same is `[Authorize]`, `[Authorize(Policy = "CanEdit")]` and `[AllowAnonymous]`. The client sends the token in the header `Authorization: Bearer <token>`.

### interview
Authentication establishes the user from the bearer token, and authorization decides access with policies. I validate the issuer, audience, signing key and lifetime, register authentication before authorization in the pipeline, and protect endpoints with RequireAuthorization or the Authorize attribute. A missing or invalid token gives 401, a valid user without the needed role gives 403, and I prefer named policies over role strings scattered in the code.

### task
`/login` is done. Now:

1. Set up JWT bearer authentication that validates the issuer, audience, signing key and lifetime (settings from the `jwt` section and `key`), and a policy `"AdminOnly"` that requires the role `admin`. Add `UseAuthentication()` and `UseAuthorization()`.
2. `GET /me` needs any logged-in user → `{ name, role }`.
3. `GET /admin/stats` needs the `"AdminOnly"` policy.
4. `GET /public` stays open.

### hints
1. AddAuthentication with the JWT bearer scheme, then AddJwtBearer setting TokenValidationParameters with the four Validate flags turned on and the valid issuer, audience and signing key filled in.
2. AddAuthorization takes options where AddPolicy names the policy and the policy builder requires a role.
3. Add the two middlewares after Build, authentication first, and chain RequireAuthorization on the two endpoints, the admin one with the policy name.
