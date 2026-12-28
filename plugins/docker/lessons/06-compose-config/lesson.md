---
id: compose-config
title: "Compose: env files, secrets and profiles"
order: 6
minutes: 18
interviewWeight: 2
topics: [docker compose, environment variables, env file, secrets, profiles, migrations]
---

## concept
A Compose file is code: it goes into git and is read by everyone. So it should hold the **shape** of the app, not its **secrets**. Compose gives you three tools for that:

- **interpolation**: `${VAR}` in the file is replaced with a value from your shell or from a `.env` file next to `compose.yaml` (keep that `.env` out of git);
- **`env_file:`**: loads a file of `KEY=value` lines into one container's environment;
- **`secrets:`**: mounts a secret as a **file** at `/run/secrets/<name>` inside the container, instead of an environment variable.

`docker compose config` prints the file with every variable filled in: the quickest way to see what Compose really runs.

## step env-files
title: No secrets in compose.yaml
kind: code
lang: yaml
check: script
minutes: 6

### concept
Two different things are both called "env file", and people mix them up:

| | `.env` next to `compose.yaml` | `env_file: api.env` on a service |
|---|---|---|
| read by | **Compose**, when it reads the file | the **container**, when it starts |
| used for | filling in `${VAR}` in `compose.yaml` | setting the container's environment |

Interpolation has useful forms:

- `${POSTGRES_PASSWORD}`: the value, or empty (with a warning) if it is not set;
- `${LOG_LEVEL:-info}`: a **default** when unset or empty;
- `${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD in .env}`: **stop** with that error when unset or empty. Use this for anything required.

### interview
I keep secrets out of compose.yaml because it's committed. Compose fills in variables like ${POSTGRES_PASSWORD} from a git-ignored .env file, with the colon-question-mark form so a missing secret stops the start with a clear error, and app-only settings go in an env_file on the service. docker compose config shows the resolved file when I need to check it.

### task
Take the real values out of `compose.yaml`:

1. `db`'s `POSTGRES_PASSWORD` comes from the variable `POSTGRES_PASSWORD`, and Compose **stops with an error** when it is not set;
2. `api`'s `DATABASE_URL` uses the same variable for its password;
3. `api` gets `JWT_SECRET` from an env file **`api.env`**, not from `environment:`.

`LOG_LEVEL: info` can stay: it is not a secret.

### hints
1. Replace each written-out secret with a variable in dollar-and-braces form. One of the interpolation forms makes a missing value an error.
2. Use the colon-question-mark form with a short message for the database password, the plain form inside the URL, and move the JWT line out into a file that the api service loads with the env_file key.

## step compose-secrets
title: Secrets as files
kind: code
lang: yaml
check: script
minutes: 6

### concept
Environment variables leak easily: `docker inspect` shows them, crash reports and debug pages print them, and child processes inherit them. **Secrets** are safer: Compose mounts each one as a read-only file at `/run/secrets/<name>`, only in the services that list it.

```yaml
services:
  db:
    secrets: [db_password]
secrets:
  db_password:
    file: ./secrets/db_password.txt   # git-ignored
```

Many official images read a secret from a file when you add `_FILE` to the variable name: `POSTGRES_PASSWORD_FILE=/run/secrets/db_password`. Your own app can do the same: read `DB_PASSWORD_FILE`, then the file.

### interview
For anything sensitive I prefer secrets over environment variables, because environment variables show up in docker inspect, logs and child processes. Compose mounts each secret as a file under /run/secrets only in the services that ask for it; official images like Postgres read the _FILE variant of their variables, and my app reads the password from the file at startup.

### task
Switch the database password from a variable to a **secret**:

1. declare a top-level secret **`db_password`** from the file `./secrets/db_password.txt`;
2. `db` uses that secret and sets **`POSTGRES_PASSWORD_FILE`** to its path, with no `POSTGRES_PASSWORD` left;
3. `api` uses the secret too, gets **`DB_PASSWORD_FILE`** set to the same path, and its `DATABASE_URL` has **no password** in it.

### hints
1. A secret needs to be declared once at the top level with where it comes from, and listed again in each service that may read it. Inside the container it is a file under the run secrets folder.
2. Add a top-level secrets map with a file key. In both services add a secrets list with the name, and set the two FILE variables to the path made of the run secrets folder and the secret's name. Remove the password part of the URL.

## step profiles-migrate
title: A migration first, tools on demand
kind: code
lang: yaml
check: script
minutes: 6

### concept
Two more `depends_on` and service tricks:

- **`condition: service_completed_successfully`** waits until a one-off service has **exited with code 0**. Perfect for database migrations: `migrate` runs, finishes, then `api` starts. If the migration fails, `api` does not start. Give a one-off service **no restart policy**, or Compose starts it again and again.
- **`profiles: [tools]`** marks a service as optional: plain `docker compose up` skips it, `docker compose --profile tools up` includes it. Good for an admin UI, a mail catcher or a load test. Services without `profiles` always start.

### interview
I run migrations as a one-off Compose service that depends on the database being healthy, and the API depends on it with service_completed_successfully, so it only starts once the schema is up to date and not at all if the migration fails. Optional helpers like an admin UI go in a profile, so they start only when I ask for them.

### task
1. Add a service **`migrate`**: built from `.`, running `npm run migrate`, with the same `DATABASE_URL` as `api`, starting once `db` is **healthy**, and with no restart policy;
2. make `api` start only after `migrate` has **completed successfully** (keep its wait for `db`);
3. add **`adminer`** (`image: adminer:5`, port `"8080:8080"`) in the profile **`tools`**.

### hints
1. The new service is a copy of how api is built, with its own command and no ports. The api service gets one more entry under depends_on with a different condition.
2. The condition for a one-off job is the one about completing successfully. The admin service gets a profiles list with the profile name in it.
