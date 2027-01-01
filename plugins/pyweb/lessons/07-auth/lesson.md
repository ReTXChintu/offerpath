---
id: auth
title: Login, tokens and permissions
order: 7
minutes: 27
interviewWeight: 3
topics: [fastapi, oauth2, jwt, authentication, authorization]
---

## concept
The Authentication lab covers sessions, tokens and attacks in depth. This lesson is only how FastAPI does it: there is no Passport and no guard class, just **dependencies** that read the request and raise when something is wrong.

`fastapi.security` adds two helpers that also fill in the "Authorize" button in `/docs`:

- `OAuth2PasswordRequestForm` reads a login **form** (`username` and `password`, form-encoded, not JSON: the OAuth2 standard says so);
- `OAuth2PasswordBearer(tokenUrl="token")` reads the token from the `Authorization: Bearer …` header, and answers 401 when it is missing. It doesn't check the token. That is your job.

`accounts.py` is given in each step. Its passwords are hashed with scrypt from the standard library. In a real project use a library for that (`pwdlib` with Argon2, or a hosted login) and not your own code.

## step login
title: POST /token
kind: code
lang: python
check: lib
minutes: 9

### concept
```python
import jwt                                              # the package is called PyJWT

token = jwt.encode({"sub": "42", "exp": expires}, KEY, algorithm="HS256")     # exp can be a datetime
claims = jwt.decode(token, KEY, algorithms=["HS256"])                         # checks signature and exp
```

`datetime.now(UTC)` gives the time with its zone. The old `datetime.utcnow()` gives one without, and has caused many tokens that expire hours early or late.

A login can leak **which accounts exist** in two ways: by a different message, and by time, because hashing takes long enough to measure. So the unknown user gets the same message, and a hash check too, against a dummy hash.

### interview
The token endpoint takes the OAuth2 form, verifies the password hash and returns a short-lived signed JWT with the user id as the subject and an expiry. A wrong password and an unknown user get the same 401, and I also verify against a dummy hash for the unknown user, so the response time doesn't reveal which accounts exist.

### task
Write `POST /token`:

- it reads the OAuth2 password **form**;
- a right password answers `{"access_token": "…", "token_type": "bearer"}`. The token is signed with `SECRET` (HS256) and holds `sub` (the username) and `exp`, **15 minutes** from now;
- a wrong password and an unknown user get the same **401**, with the header `WWW-Authenticate: Bearer`;
- an unknown user costs one password check too (`DUMMY_HASH` is given).

### hints
1. The form helper is a class, and a class can be a dependency: annotate the parameter with it and an empty Depends.
2. Choose the hash first: the user's, or the dummy one when there is no user. Then verify once, and decide after that.
3. HTTPException takes headers as a third argument.
4. For the expiry, add a timedelta to the current time in UTC.

## step current-user
title: Who is calling?
kind: code
lang: python
check: lib
minutes: 9

### concept
The current user is a chain of two dependencies: one finds the token, the next turns it into a user. Every route that needs a user asks for the second one.

```python
bearer = OAuth2PasswordBearer(tokenUrl="token")

def get_current_user(token: Annotated[str, Depends(bearer)]) -> User: ...

CurrentUser = Annotated[User, Depends(get_current_user)]

@app.get("/me")
def me(user: CurrentUser): ...
```

`jwt.decode` raises a subclass of `jwt.InvalidTokenError` for everything that can be wrong: a bad signature, an expired token, garbage. Two things it can't know for you:

- **which algorithms you accept.** Always name them. Reading the algorithm from the token's own header is a classic hole;
- **whether the user still exists** and is still active. The token was true when it was signed.

`options={"require": ["exp", "sub"]}` refuses a token without these claims.

### interview
I turn the bearer token into a user in a dependency. It decodes with a fixed list of algorithms, requires the expiry and the subject, and then loads the user, because a valid signature doesn't mean the account is still active. Any failure is the same 401 with a WWW-Authenticate header. Routes only ask for the current user, so the check can't be forgotten inside a handler.

### task
Write `get_current_user`. It returns the `User`, and every one of these is a **401** with `WWW-Authenticate: Bearer`:

- no token; a token that is garbage, expired, or signed with another key;
- a token without an `exp` or without a `sub`;
- a `sub` that is unknown, or whose user has `active` set to `False`.

`GET /me` uses it and is done.

### hints
1. Take the token from the bearer helper, decode it in a try, and turn the library's base error into the 401.
2. By default a token without an expiry is accepted for ever. One of the options of decode changes that.
3. After decoding, look the user up. Nobody found and not active end in the same 401: build it once.

## step permissions
title: 401, 403 or 404
kind: code
lang: python
check: lib
minutes: 9

### concept
Nest has `@Roles('admin')` with a guard that reads metadata. Here it is a function that **builds** a dependency:

```python
def require_scope(scope: str):
    def check(user: CurrentUser) -> User:
        if scope not in user.scopes:
            raise HTTPException(status_code=403, detail="Not allowed")
        return user
    return check

@app.get("/stats", dependencies=[Depends(require_scope("stats:read"))])      # the value isn't needed
def stats(): ...
```

The same list can go on a whole router: `APIRouter(prefix="/admin", dependencies=[...])`. Then a new route in it can't be forgotten.

| Status | It means |
|---|---|
| 401 | I don't know who you are |
| 403 | I know who you are, and you may not do this |
| 404 | for **someone else's row**: don't confirm that it exists |

A role check is not enough for rows. "May this user read **this** application?" has to be asked with the row at hand, best inside the query itself: `WHERE id = :id AND owner = :me`. Forgetting it is the most common hole in real APIs (IDOR, or broken object-level authorization).

### interview
I build role checks as a dependency factory and attach them to the router, so every route below it is protected. Roles don't cover ownership, though: for a row I filter by the owner in the query and return 404 for somebody else's row, so the API doesn't even confirm that it exists. 401 means not authenticated, 403 means authenticated but not allowed.

### task
`get_current_user` is done. Add the permissions:

- `GET /applications/{id}`: the owner gets it. Anyone else gets the same **404** as for an id that doesn't exist. An admin may read all;
- everything under `/admin` is for the role `admin`: **403** for others, **401** without a token. Protect the **router**, so the route added next year is covered too;
- write the role check as `require_role(role)`, so it works for other roles as well.

### hints
1. Write a function that takes the role and returns an inner function. The inner one asks for the current user and raises the 403.
2. The router takes a list of dependencies when it is made, so it has to be made after the function exists.
3. In the applications route, treat a missing row and a row of somebody else in one condition, so both answers are the same.
