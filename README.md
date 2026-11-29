# Task API

A task management API built with Node.js, Express, and SQLite.
Tasks are saved in a database file and survive server restarts.
Swagger UI provides interactive API documentation.

## Requirements

- A current Node.js 22.x release
- npm
- DB Browser for SQLite to inspect the database

For Node 22, use version 22.14.0 or newer. Older patches such as
22.13.1 are incompatible with the native interface used by
better-sqlite3 13.x.

## Setup

```bash
git clone https://github.com/linyvonnea/flyrank-task-api.git
cd flyrank-task-api
npm ci
```

If using nvm, activate a current Node 22 before installing dependencies:

```bash
nvm install 22
nvm use 22
```

## Start the server

```bash
npm start
```

API: http://localhost:3000

Swagger UI: http://localhost:3000/docs

The database file and table are created automatically.
No manual database setup is required.

## Why SQLite?

SQLite keeps the database in a single file, requires no separate
database server, and preserves data across application restarts.

The database is stored in tasks.db beside db.js.
The file is git-ignored so each clone creates its own database.

Startup creates the tasks table if needed and inserts three sample
tasks only when the table is empty. Regular restarts do not duplicate
the seeds. If the table is emptied, the next startup seeds it again.

## Endpoints

| Method | Path | Behavior |
|---|---|---|
| GET | / | API information |
| GET | /health | Server health |
| GET | /tasks | List tasks |
| GET | /tasks/:id | Get one task |
| POST | /tasks | Create a task |
| PUT | /tasks/:id | Update title, done, or both |
| DELETE | /tasks/:id | Delete a task |

Successful reads and updates return 200.
Creating a task returns 201.
Deleting a task returns 204 with an empty body.
Invalid task bodies return 400.
Unknown task IDs return 404.

## Example

On a freshly seeded database:

```bash
curl -i http://localhost:3000/tasks/1
```

Response: HTTP 200

```json
{
  "id": 1,
  "title": "Buy groceries",
  "done": false
}
```

## Database implementation

All CRUD operations use SQL with parameterized placeholders for
user-supplied values.

SQLite stores done as 0 or 1. The toTask helper converts those values
to JSON booleans so the API keeps its original response format.

POST requires a non-empty string title.
PUT accepts a non-empty string title, a boolean done, or both.

## SQL exercise

```sql
SELECT * FROM tasks WHERE done = 1;
```

On the freshly seeded database, this returns the completed task,
“Finish assignment.”

[SQL exploration notes](docs/sql-exploration.md)

## Database screenshot

![Tasks in DB Browser for SQLite](docs/sqlite-browser.png)

## Persistence verification

Create a task, restart the server, and retrieve it by ID.
The task remains available because it is stored in tasks.db.

Updates and deletions also persist after restarting the server.



## A3 progress: PostgreSQL in Docker

PostgreSQL 17 runs in a Docker container named taskdb.
Its data is stored in the named volume taskdata.

Create .env from .env.example and set a local database password.
With Docker Desktop running, start the database using:

```bash
docker run --name taskdb \
  --env-file .env \
  -p 127.0.0.1:5432:5432 \
  -v taskdata:/var/lib/postgresql/data \
  -d postgres:17
```

For subsequent starts of the existing container:

```bash
docker start taskdb
```

Open its SQL prompt:

```bash
docker exec -it taskdb psql -U postgres -d tasks
```

At this stage, the API still uses SQLite. Connecting it to PostgreSQL
is the next stage.


# Task API — PostgreSQL and Docker

A task management API built with Node.js, Express, and PostgreSQL.
Docker Compose starts the API and database together.
A persistent volume keeps tasks across full-stack restarts.

The project evolved from in-memory storage to SQLite, then PostgreSQL,
while keeping the same task endpoints and response shapes.

## Requirements

Docker Desktop running, with Docker Compose available.

## Setup and run

```bash
git clone https://github.com/linyvonnea/flyrank-task-api.git
cd flyrank-task-api
cp .env.example .env
docker compose up
```

The example environment values work for a fresh local exercise.
To choose your own password, update both password entries in .env.
For this exercise, use letters, numbers, and underscores.

API: http://localhost:3000

Swagger UI: http://localhost:3000/docs

After changing application code, rebuild with:

```bash
docker compose up --build
```

## Environment variables

| Variable | Purpose |
|---|---|
| POSTGRES_USER | Database username |
| POSTGRES_PASSWORD | Local database password |
| POSTGRES_DB | Database name |
| DATABASE_URL | Connection string for running Node locally |

Compose builds the API connection string from the POSTGRES variables,
using db as the database hostname.

The local DATABASE_URL uses 127.0.0.1 because it connects from the Mac
to the database's published port.

.env is git-ignored. .env.example documents the required variables.

## Endpoints

| Method | Path | Behavior |
|---|---|---|
| GET | / | API information |
| GET | /health | Server health |
| GET | /tasks | List tasks |
| GET | /tasks/:id | Get one task |
| POST | /tasks | Create a task |
| PUT | /tasks/:id | Update title, done, or both |
| DELETE | /tasks/:id | Delete a task |

Successful reads and updates return 200.
Creating returns 201.
Deleting returns 204 with an empty body.
Invalid task bodies return 400.
Unknown task IDs return 404.

## Example request and actual response

```bash
curl -i http://localhost:3000/tasks/1
```

```text
HTTP/1.1 200 OK
X-Powered-By: Express
Content-Type: application/json; charset=utf-8
Content-Length: 45
ETag: W/"2d-Gv8HDdZD1sn+UqMseo56OTgQmek"
Date: Tue, 17 Nov 2026 09:29:18 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"id":1,"title":"Buy groceries","done":false}
```

## Database implementation

All database queries live in taskRepository.js.

Queries use parameterized placeholders.
PostgreSQL returns done as a JSON boolean through the pg driver.

Startup creates the tasks table automatically and seeds three sample
tasks when the table is empty. Repeated restarts do not duplicate them.

## Persistence

The db service stores its data in a named Docker volume.

To verify persistence, create a task and run:

```bash
docker compose down
docker compose up
```

Retrieve the same task by ID; it remains available.

## Inspect the database

```bash
docker compose exec db psql -U postgres -d tasks
```

Inside psql:

```sql
SELECT * FROM tasks ORDER BY id;
```

![PostgreSQL table and rows](docs/postgres-docker.png)

## Files

| File | Responsibility |
|---|---|
| app.js | HTTP routes and validation |
| taskRepository.js | PostgreSQL queries and initialization |
| Dockerfile | API image |
| compose.yaml | API, database, networking, and volume |
| .env.example | Configuration template |




## A4 — Authentication with Supabase

This stage adds email/password authentication to the Task API. Express receives
signup and login requests, Supabase Auth manages the accounts and sessions, and
reusable middleware verifies access tokens before protected route handlers run.

### Authentication endpoints

| Method | Path | Access | Successful response |
| --- | --- | --- | --- |
| POST | `/auth/signup` | Public | `201` with a message and user details |
| POST | `/auth/login` | Public | `200` with access/refresh tokens and user details |
| POST | `/auth/logout` | Bearer access token | `204`, no response body |
| GET | `/public/info` | Public | `200` with a public message |
| GET | `/protected/profile` | Bearer access token | `200` with the verified user's ID and email |

The existing `/` and `/health` routes remain public. All methods under `/tasks`
and `/tasks/:id` require a valid access token.

### Configuration and startup

Follow the existing database and Docker setup instructions in this README.
Add the Supabase settings to your local `.env`, using the variable names in
`.env.example`:

```dotenv
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
```

The examples above are placeholders. The Supabase key identifies the project;
the access token returned by login identifies the signed-in user.

Start the API and PostgreSQL:

```bash
docker compose up --build
```

Wait for the API's listening message, and leave this terminal running.
Use another terminal for the requests below.

- API base URL: http://localhost:3000
- Swagger UI: http://localhost:3000/docs

If the Supabase project requires email confirmation, confirm the account's email
before attempting to log in.

### Request flow

1. Sign up with an email address you own and a new test password.
2. Confirm the email if required by the Supabase project.
3. Log in with the same email and password.
4. Send the returned `access_token` in the `Authorization` header.
5. The middleware verifies the token with `supabase.auth.getUser(token)`.
6. On success, the middleware attaches the verified user and token to the request
   and calls `next()` so the route handler can run.
7. Log out using the same session's access token, then clear saved tokens on the client.

### curl walkthrough

Replace `YOUR_EMAIL` and `YOUR_TEST_PASSWORD` before running these requests.
For an existing confirmed test account, start with login.

Sign up:

```bash
curl -i -X POST http://127.0.0.1:3000/auth/signup \
  -H 'Content-Type: application/json' \
  -d '{"email":"YOUR_EMAIL","password":"YOUR_TEST_PASSWORD"}'
```

Expected success: `201 Created`.

Log in:

```bash
curl -i -X POST http://127.0.0.1:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"YOUR_EMAIL","password":"YOUR_TEST_PASSWORD"}'
```

Expected success: `200 OK`. Copy only the `access_token` value into a shell
variable in the same terminal:

```bash
TASK_API_TOKEN='PASTE_YOUR_ACCESS_TOKEN_HERE'
```

Request the protected profile:

```bash
curl -i http://127.0.0.1:3000/protected/profile \
  -H "Authorization: Bearer $TASK_API_TOKEN"
```

Expected success: `200 OK` with a `user` object containing `id` and `email`.

Request the protected task list:

```bash
curl -i http://127.0.0.1:3000/tasks \
  -H "Authorization: Bearer $TASK_API_TOKEN"
```

Expected success: `200 OK` with the task array.

Log out:

```bash
curl -i -X POST http://127.0.0.1:3000/auth/logout \
  -H "Authorization: Bearer $TASK_API_TOKEN"
```

Expected success: `204 No Content`, with an empty response body.
After success, clear the saved terminal value:

```bash
unset TASK_API_TOKEN
```

### Swagger walkthrough

1. Open http://localhost:3000/docs.
2. Execute `GET /public/info`; expect `200`.
3. Execute `GET /protected/profile` before authorizing; expect `401`.
4. Execute `POST /auth/login` with the existing test account; expect `200`.
5. Copy the returned `access_token`.
6. Click **Authorize**, paste only the token value (without quotes or the
   `Bearer` prefix), click **Authorize**, and close the dialog.
7. Execute `GET /protected/profile` and `GET /tasks`; expect `200`.
8. Execute `POST /auth/logout`; expect `204`.
9. Use **Authorize → Logout** to clear Swagger UI's saved authorization.

The OpenAPI `bearerAuth` scheme describes how Swagger sends the header.
The Express `requireAuth` middleware performs the authentication check.
Swagger UI does not automatically save tokens returned by the login operation.

### Verification cases

These are expected results to check against actual requests.

| Request or condition | Expected result |
| --- | --- |
| `GET /health`, no token | `200` |
| `GET /public/info`, no token | `200` |
| Signup/login with missing email or password | `400` |
| Login with incorrect credentials | `401` |
| Protected route with no Authorization header | `401` |
| Protected route with a malformed Authorization header | `401` |
| Protected route with a fake or tampered access token | `401` |
| Protected route with a genuinely expired Supabase access token | `401` |
| Protected profile or task list with a valid access token | `200` |
| Task creation without a token, even with a valid task body | `401`, task not created |
| Logout with a valid access token | `204`, no response body |

To check a tampered token, obtain a valid token and set `TASK_API_TOKEN` first,
then run:

```bash
curl -i http://127.0.0.1:3000/protected/profile \
  -H "Authorization: Bearer ${TASK_API_TOKEN}tampered"
```

Appending text changes the JWT signature. Expect `401`.

To check expiry, retain a real Supabase-issued access token from a fresh login,
keep that session active until the token expires, then send the token to the
same protected endpoint. Use the login response's
`expires_in` as a guide; the token's `exp` claim records its actual expiry.
A forged token with an edited expiry also changes the signature and does not
isolate the expiry check.

### Session behavior and scope

- Logout uses `supabase.auth.admin.signOut(accessToken, "local")` to sign out the
  session associated with the supplied token.
- Supabase revokes that session's refresh tokens. An already issued access JWT
  may remain valid until its expiry, so clients also clear their saved tokens.
- Authenticated users currently share the existing task list. Per-user task
  ownership and role-based permissions are outside this implementation.
- Missing, malformed, invalid, or expired Bearer tokens receive `401` JSON errors.
  Authentication rate limits receive `429`; authentication service failures
  receive `502`; unexpected middleware errors receive `500`.

### Files added or updated for authentication

- `auth/supabaseClient.js`: client factory and startup connection check.
- `auth/routes.js`: signup, login, and protected logout routes.
- `auth/requireAuth.js`: Bearer token verification and request user context.
- `app.js`: auth router mounting, task protection, public info, and profile.
- `openapi.json`: endpoint schemas, Bearer authentication, and error responses.
- `.env.example`: placeholder configuration for local setup.
- `compose.yaml`: environment configuration for the containerized API.

### Swagger screenshot

![Swagger authentication endpoints and a successful protected profile request](docs/a4-swagger.png)

### References

- [Supabase: getUser](https://supabase.com/docs/reference/javascript/auth-getuser)
- [Supabase: server-side signOut](https://supabase.com/docs/reference/javascript/auth-admin-signout)
- [Supabase: signing out and token expiry](https://supabase.com/docs/guides/auth/signout)
- [Swagger: Bearer authentication](https://swagger.io/docs/specification/v3_0/authentication/bearer-authentication/)



## A17 — Support triage

This feature will classify one support message into a category and urgency,
with confidence and a short reason.

Provider: OpenRouter.
Configured model: `openrouter/free`.

The client reads `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL`, allowing a
compatible provider to be selected through configuration.

Provider smoke test:

```bash
node --env-file=.env src/llm/hello.js


### A17 — Triage stub mode

Set `LLM_STUB=1` in `.env` and restart the API.

In stub mode, every valid request returns the same schema-validated response
without calling a model.

Valid request:

```bash
curl -i -X POST http://127.0.0.1:3000/triage \
  -H 'Content-Type: application/json' \
  -d '{"text":"I was charged twice for my subscription."}'
```

Expected: HTTP 200 with:

```json
{
  "category": "other",
  "urgency": "normal",
  "confidence": 0,
  "reason": "Stub mode returned this fixed response without a model call."
}
```

Invalid request:

```bash
curl -i -X POST http://127.0.0.1:3000/triage \
  -H 'Content-Type: application/json' \
  -d '{}'
```

Expected: HTTP 400 with an `issues` entry naming the `text` field.


### A17 — Real model integration

POST /triage uses OpenRouter with the model configured through LLM_MODEL.
Its versioned system prompt is stored in prompts/triage-v1.md.

Customer text is JSON-encoded and sent as a separate user message.
Temperature is set to 0. Responses are parsed and schema-validated
before being returned.

The client has a 30-second timeout and automatic SDK retries disabled.

### A17 — Output validation and repair

Model responses are parsed and validated against the triage schema.
The parser handles JSON wrapped in Markdown fences or introductory text.

A parsing or schema failure triggers exactly one repair attempt,
including the rejected answer and its validation error.

If repair also fails validation, the endpoint returns HTTP 422.
The input, prompt version, rejected outputs, and errors are appended
to logs/quarantine.jsonl. Raw model output is never returned to callers.

Docker mounts ./logs at /app/logs so quarantine entries survive rebuilds.

### A17 — Reliability and usage logging

Each provider call has a timeout of at most 30 seconds.
Provider calls and retry waits share a 60-second budget per request.

SDK retries are explicitly disabled with maxRetries: 0.
Application code allows three transport retries shared across the
original generation and its single repair attempt: at most five calls.

Timeouts, HTTP 408, HTTP 429, and HTTP 5xx are retryable.
HTTP 400, 401, and 403 are never retried.

Retry delays use exponential backoff of 1, 2, and 4 seconds,
plus 0–250 milliseconds of jitter. Retry-After is respected in
seconds or HTTP-date format. If its delay exceeds the remaining
budget, the endpoint returns 503 with a Retry-After header.

Each provider call writes a structured llm_call log containing
the request ID, prompt version, requested and actual model,
input tokens, output tokens, reported cost in credits,
duration, repair count, and outcome. Missing usage remains null.

LLM_ENABLED=false returns a deterministic manual-review fallback
without making a model call. It takes priority over stub mode.