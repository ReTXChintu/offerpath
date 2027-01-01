---
id: pydantic
title: Request bodies with Pydantic
order: 3
minutes: 26
interviewWeight: 3
topics: [pydantic, fastapi, validation, pydantic settings]
---

## step job-body
title: A body that refuses bad input
kind: code
lang: python
check: lib
minutes: 10

### concept
A parameter whose type is a Pydantic **model** is read from the JSON body. Think of class-validator and class-transformer in one, driven by type hints, or of Zod where the schema **is** the type:

```python
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

class BookIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    title: str = Field(min_length=1, max_length=200)
    isbn: str
    pages: int | None = Field(default=None, gt=0)
    first_printed: int | None = None
    reprinted: int | None = None

    @field_validator("isbn")                  # one field, after its own type check
    @classmethod
    def clean_isbn(cls, value: str) -> str:
        return value.replace("-", "")         # return the new value

    @model_validator(mode="after")            # the whole object, for rules across fields
    def dates_make_sense(self):
        if self.reprinted and self.first_printed and self.reprinted < self.first_printed:
            raise ValueError("reprinted can't be before first_printed")
        return self                           # don't forget this
```

- By default unknown fields are **dropped silently**, like `whitelist: true`. `extra="forbid"` refuses them, like `forbidNonWhitelisted`.
- By default Pydantic **converts** when nothing is lost: `"42"` is accepted for an `int`. `strict=True` turns that off.
- `str | None` with no default is **required but may be null**. Add `= None` to make it optional.
- A validator raises `ValueError`, and FastAPI turns it into a 422. Don't raise an HTTPException there.

### interview
Pydantic parses and validates the body into a typed object before my handler runs. Constraints go on the fields, a field validator cleans or checks one value, and a model validator checks rules across fields, such as minimum below maximum. I forbid unknown fields on write endpoints, so a typo in a client fails loudly and nobody can slip in a field I never meant to accept.

### task
Write the `JobIn` model. `POST /jobs` is done: it stores what the model gives it.

- `title`: required, 1 to 120 characters, spaces at the ends removed first (so `"   "` is refused);
- `salary_min` and `salary_max`: optional whole numbers, 0 or more. When both are given, `salary_max` can't be below `salary_min`;
- `tags`: a list of strings, empty by default. Stored in lower case, without spaces at the ends and **without duplicates**, in the order they came;
- an unknown field is a 422.

### hints
1. Start with the four fields and their constraints. That alone turns most checks green.
2. Removing spaces and refusing unknown fields are both settings of the model's config, so no validator is needed for them.
3. The tags need a field validator that returns a new list. The keys of a dict keep their order and can't repeat, which is a short way to drop duplicates.
4. The salary rule looks at two fields, so it belongs in a model validator that runs after the fields. Compare only when both are there, and remember that 0 is a real salary but counts as false.

## step partial-update
title: PATCH: left out is not the same as null
kind: code
lang: python
check: lib
minutes: 8

### concept
In JavaScript a missing key is `undefined` and an empty one is `null`. Python has only `None`, so this question comes up in every FastAPI code review: **did the client send null, or nothing?**

A model remembers which fields were really in the body:

```python
class BookPatch(BaseModel):
    title: str | None = None
    subtitle: str | None = None

patch = BookPatch.model_validate({"subtitle": None})
patch.model_dump()                       # {"title": None, "subtitle": None}   the title would be wiped
patch.model_dump(exclude_unset=True)     # {"subtitle": None}                  only what was sent
```

One more trap. `title: str | None = None` also lets a client send `{"title": null}`, although a title can't be empty. The type is what may be **sent**, and the default is only used when nothing was. A default is not validated, so a field can have a strict type and a default that is never read.

### interview
For PATCH I make every field optional and apply only what the client sent, using model_dump with exclude_unset. That separates a missing field from an explicit null: null clears an optional column, missing leaves it alone. And I keep the type of required columns non-nullable, so sending null for a title is a 422 and not an empty title in the database.

### task
`PATCH /jobs/{job_id}` wipes every field the client didn't send. Fix `JobPatch` and the route:

- only the fields that were sent change, and an empty body changes nothing;
- `note` can be cleared with `{"note": null}`;
- `title` and `salary` can be left out, but `null` for them is a 422. A salary of `0` is allowed and must be stored.

### hints
1. The dump of the model has an option that leaves out what the client didn't send. Update the stored job with that.
2. Checking each value with if before you copy it loses a salary of 0 and a note that should be cleared.
3. For title and salary, take None out of the type and keep a default, so the field may be missing but not null.

## step settings
title: Settings that fail at start-up
kind: code
lang: python
check: lib
minutes: 8

### concept
Nest has `@nestjs/config` with a validation schema. Here it is `pydantic-settings`: a model whose values come from **environment variables**.

```python
from functools import lru_cache
from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="SHOP_", env_file=".env")

    redis_url: str                                  # SHOP_REDIS_URL, required
    page_size: int = Field(default=20, ge=1)        # SHOP_PAGE_SIZE="50" becomes 50
    api_key: SecretStr                              # prints as **********
    countries: list[str] = []                       # SHOP_COUNTRIES='["IN", "DE"]' (JSON)

@lru_cache
def get_settings() -> Settings:
    return Settings()
```

- Names match without case, after the prefix.
- A missing or wrong value raises a `ValidationError` that names the variable. Build the settings when the app starts, so a bad deployment fails there and not on the first request at night.
- `SecretStr` hides the value in logs and error pages. `get_secret_value()` returns the text.
- `lru_cache` on a function without arguments makes it run once. As a dependency (`Depends(get_settings)`) a test can replace it.

### interview
I keep configuration in one typed settings class that reads environment variables, so a missing or malformed value stops the app at start-up with a clear message. Secrets are SecretStr, so they don't end up in a log. I expose it through a cached function used as a dependency, which means one instance in production and an easy override in tests.

### task
`config.py` reads the environment by hand: a missing variable shows up as `None` later, and `"false"` counts as true. Write `Settings` with the prefix `TRACKER_`:

- `database_url`: text, required;
- `jwt_secret`: required, at least 32 characters, and never readable in a print or a log;
- `token_minutes`: a whole number, at least 1, default 30;
- `debug`: default `False`;
- `allowed_origins`: a list of texts, default empty.

`get_settings()` returns the same object every time.

### hints
1. Subclass the settings class and declare five annotated fields. The names in the environment follow from the prefix.
2. For the secret, use the secret string type. A minimum length can be set on it with a Field, as on a normal string.
3. Booleans and numbers need no code: the type hints convert them.
4. To get one object for the whole process, cache the function that builds it.
