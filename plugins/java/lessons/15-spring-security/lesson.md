---
id: spring-security
title: Spring Security and JWT
order: 15
minutes: 18
interviewWeight: 3
topics: [spring security, securityfilterchain, jwt, authentication, authorization, roles, csrf, oauth2 resource server, password encoder]
---

## step filter-chain
title: The security filter chain
kind: code
lang: java
check: lib
minutes: 9

### concept
Spring Security is a chain of servlet **filters** in front of your controllers, comparable to Express middleware. As soon as its starter is there, **everything is closed**. You open it again with a bean:

```java
@Bean
SecurityFilterChain api(HttpSecurity http) throws Exception {
    return http
            .authorizeHttpRequests(a -> a
                    .requestMatchers(HttpMethod.GET, "/books/**").permitAll()
                    .requestMatchers("/reports/**").hasRole("MANAGER")
                    .anyRequest().authenticated())
            .httpBasic(Customizer.withDefaults())
            .csrf(csrf -> csrf.disable())
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .build();
}
```

- The rules are read **from top to bottom, and the first match decides**. A broad rule at the top makes the ones below it useless. End with `anyRequest()`.
- **401** means "I don't know who you are", **403** "I know you, and you may not".
- `hasRole("ADMIN")` looks for the authority `ROLE_ADMIN`; `hasAuthority("jobs:write")` takes the text as it is.
- **CSRF** protection is on by default, so each POST without a token is refused with a 403. (Often you see a 401 instead: the error page `/error` needs a login as well.) It protects browsers that send a session cookie by themselves. An API that gets its credentials in the `Authorization` header doesn't need it.

Passwords are stored with a slow hash: `BCryptPasswordEncoder`. After the login, `SecurityContextHolder` keeps the user in a `ThreadLocal` for the request (and clears it afterwards).

### interview
Spring Security is a chain of filters before the DispatcherServlet: one authenticates the request and stores the result in the SecurityContext, a later one checks the authorization rules. I declare a SecurityFilterChain bean, with rules from specific to general, because the first match wins. For a stateless API with tokens in the header I disable CSRF and sessions; with cookies I'd leave CSRF on. Missing credentials give 401, missing rights 403.

### task
Write the `SecurityFilterChain`. Log in with HTTP Basic (the users `asha` with the role USER and `admin` with ADMIN are given), without sessions:

- `GET /jobs` and `GET /jobs/{id}`: for everybody
- `GET /jobs/drafts`: only for ADMIN
- `POST /jobs`: for every logged-in user
- `DELETE /jobs/{id}`: only for ADMIN
- everything else: logged in

### hints
1. The address for drafts also fits the pattern for single jobs. What does that mean for the order of the rules?
2. A matcher can take an HTTP method and a pattern; two stars stand for all that follows.
3. If a correct login is refused for its POST, the rules may be fine: think of the protection that is on by default and made for browser sessions.

## step jwt
title: Login with a JWT
kind: code
lang: java
check: lib
minutes: 9

### concept
A **JWT** is three Base64 parts, `header.payload.signature`. The payload holds **claims**: `sub` (who), `exp` (until when), `iss` (who made it), and your own, such as `roles`. It is **signed, not encrypted**: everybody can read it, nobody can change it unnoticed.

An API that accepts such tokens is a **resource server**, and Spring has it ready. You write no filter:

```java
http.oauth2ResourceServer(o -> o.jwt(Customizer.withDefaults()));

@Bean
JwtDecoder decoder() {          // checks the signature, exp and nbf
    return NimbusJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build();
}
```

By default the claim `scope` becomes authorities such as `SCOPE_read`. If your token has `roles`, a bean says how to read it:

```java
@Bean
JwtAuthenticationConverter converter() {
    var authorities = new JwtGrantedAuthoritiesConverter();
    authorities.setAuthoritiesClaimName("groups");
    authorities.setAuthorityPrefix("GROUP_");
    var converter = new JwtAuthenticationConverter();
    converter.setJwtGrantedAuthoritiesConverter(authorities);
    return converter;
}
```

In a controller, `@AuthenticationPrincipal Jwt jwt` gives you the token.

**HS256** uses one shared secret: whoever can check tokens can also make them. With several services use **RS256**: the login service (Keycloak, Auth0, Entra ID) signs with its private key, and the others need only `issuer-uri` in the configuration to fetch the public one.

A JWT can't be taken back before it expires, so make it short-lived (minutes) and add a refresh token that the server stores and can delete.

### interview
A JWT is signed, not encrypted, so nothing secret belongs in it. In Spring I configure the API as an OAuth2 resource server: it checks signature and expiry, and a converter maps my roles claim to authorities. I don't write my own JWT filter. Across services I prefer RS256 with the issuer's public keys to a shared secret. Tokens can't be revoked easily, so access tokens live for minutes, and refresh tokens are stored on the server.

### task
The login that issues tokens is given (`Tokens`, HS256, with the key `Tokens.KEY`). Finish the configuration, so that the API accepts them:

- every request needs a valid token in `Authorization: Bearer …`, otherwise 401, also when it is expired or signed with another key
- the claim `roles` (for example `["ADMIN"]`) becomes the roles, and `GET /admin/stats` is only for ADMIN
- `GET /me` returns the token's subject

### hints
1. Three beans: the chain, a decoder built from the key, and a converter for the roles.
2. hasRole adds ROLE_ to the name it looks for. Which prefix must your converter then give to each entry of the claim?
3. Once the converter bean exists, the default settings for jwt find it. For /me, the principal of the request is the token itself, and it has a method for the subject.
