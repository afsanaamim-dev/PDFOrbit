import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createServer as createTcpServer } from "node:net";
import path from "node:path";
import { after, before, test } from "node:test";

const accounts = new Map([
  ["active@pdforbit.test", { id: "00000000-0000-4000-8000-000000000001", status: "active" }],
  ["inactive@pdforbit.test", { id: "00000000-0000-4000-8000-000000000002", status: "suspended" }],
  ["missing@pdforbit.test", { id: "00000000-0000-4000-8000-000000000003", status: null }],
  ["refresh@pdforbit.test", { id: "00000000-0000-4000-8000-000000000004", status: "active" }],
]);
const allowedOrigin = "http://localhost:3000";
const mockSupabasePort = 46183;
const usersById = new Map([...accounts.values()].map((account) => [account.id, account]));
const usersByAccessToken = new Map();
const usersByRefreshToken = new Map();
const authPaths = [];
let refreshRequests = 0;
let supabaseServer;
let nextServer;
let appOrigin;
let supabaseOrigin;

function respond(response, status, body, headers = {}) {
  response.writeHead(status, { "content-type": "application/json", ...headers });
  response.end(body === null ? "" : JSON.stringify(body));
}

function userFor(account, email) {
  return {
    id: account.id,
    aud: "authenticated",
    role: "authenticated",
    email,
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: {},
    identities: [],
    created_at: "2026-01-01T00:00:00.000Z",
    confirmed_at: "2026-01-01T00:00:00.000Z",
    email_confirmed_at: "2026-01-01T00:00:00.000Z",
  };
}

function issueSession(account, email) {
  const suffix = `${account.id}-${Date.now()}-${Math.random()}`;
  const accessToken = `access-${suffix}`;
  const refreshToken = `refresh-${suffix}`;
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  const user = userFor(account, email);
  usersByAccessToken.set(accessToken, { account, email, expiresAt });
  usersByRefreshToken.set(refreshToken, { account, email });
  return {
    access_token: accessToken,
    token_type: "bearer",
    expires_in: expiresAt - Math.floor(Date.now() / 1000),
    expires_at: expiresAt,
    refresh_token: refreshToken,
    user,
  };
}

async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

function startSupabaseMock() {
  supabaseServer = createServer(async (request, response) => {
    try {
      const requestUrl = new URL(request.url, "http://127.0.0.1");
      authPaths.push(requestUrl.pathname);

      if (requestUrl.pathname === "/auth/v1/token" && requestUrl.searchParams.get("grant_type") === "password") {
        const body = await readJson(request);
        const account = accounts.get(body.email);
        if (!account || body.password !== "test-password") {
          respond(response, 400, { code: "invalid_credentials", message: "Invalid login credentials" });
          return;
        }
        respond(response, 200, issueSession(account, body.email));
        return;
      }

      if (requestUrl.pathname === "/auth/v1/token" && requestUrl.searchParams.get("grant_type") === "refresh_token") {
        const body = await readJson(request);
        const previous = usersByRefreshToken.get(body.refresh_token);
        if (!previous) {
          respond(response, 400, { code: "invalid_grant", message: "Invalid refresh token" });
          return;
        }
        refreshRequests++;
        respond(response, 200, issueSession(previous.account, previous.email));
        return;
      }

      if (requestUrl.pathname === "/auth/v1/user") {
        const accessToken = request.headers.authorization?.replace(/^Bearer\s+/i, "") ?? "";
        const session = usersByAccessToken.get(accessToken);
        if (!session || session.expiresAt <= Math.floor(Date.now() / 1000)) {
          respond(response, 401, { message: "Invalid or expired token" });
          return;
        }
        respond(response, 200, userFor(session.account, session.email));
        return;
      }

      if (requestUrl.pathname === "/auth/v1/logout") {
        respond(response, 204, null);
        return;
      }

      if (requestUrl.pathname === "/rest/v1/rpc/check_api_rate_limit") {
        respond(response, 200, { allowed: true, retry_after: 60 });
        return;
      }

      if (requestUrl.pathname === "/rest/v1/user_profiles") {
        const userId = requestUrl.searchParams.get("id")?.replace(/^eq\./, "");
        const account = usersById.get(userId);
        const email = [...accounts.entries()].find(([, value]) => value.id === userId)?.[0] ?? "";
        const rows = account?.status
          ? [{ full_name: "Test User", account_status: account.status, email }]
          : [];
        respond(response, 200, rows, { "content-range": `0-${Math.max(0, rows.length - 1)}/${rows.length}` });
        return;
      }

      if (requestUrl.pathname.startsWith("/rest/v1/")) {
        respond(response, 200, [], { "content-range": "*/0" });
        return;
      }

      respond(response, 404, { message: "Not found" });
    } catch {
      respond(response, 500, { message: "Mock Supabase failure" });
    }
  });
  return new Promise((resolve) => {
    supabaseServer.listen(mockSupabasePort, "127.0.0.1", () => {
      supabaseOrigin = `http://127.0.0.1:${mockSupabasePort}`;
      resolve();
    });
  });
}

async function getFreePort() {
  const server = createTcpServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForApp() {
  for (let attempt = 0; attempt < 80; attempt++) {
    if (nextServer.exitCode !== null) throw new Error("The isolated Next.js test server exited during startup.");
    try {
      const response = await fetch(`${appOrigin}/login`);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("The isolated Next.js test server did not become ready.");
}

async function runNextCommand(args, env) {
  const nextPath = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  const command = spawn(process.execPath, [nextPath, ...args], {
    cwd: process.cwd(),
    env,
    stdio: "ignore",
  });
  await new Promise((resolve, reject) => {
    command.once("error", reject);
    command.once("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Next.js command failed with exit code ${code}.`));
    });
  });
}

function mergeCookies(response, current = "") {
  const cookies = new Map(
    current.split(";").filter(Boolean).map((part) => {
      const separator = part.indexOf("=");
      return [part.slice(0, separator), part.slice(separator + 1)];
    }),
  );
  for (const header of response.headers.getSetCookie()) {
    const [pair, ...attributes] = header.split(";");
    const separator = pair.indexOf("=");
    const name = pair.slice(0, separator);
    if (attributes.some((attribute) => /^\s*max-age=0\s*$/i.test(attribute))) {
      cookies.delete(name);
    } else {
      cookies.set(name, pair.slice(separator + 1));
    }
  }
  return [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");
}

function expireAuthCookie(cookieHeader) {
  const cookies = new Map(
    cookieHeader.split(";").filter(Boolean).map((part) => {
      const separator = part.indexOf("=");
      return [part.slice(0, separator), part.slice(separator + 1)];
    }),
  );
  const name = [...cookies.keys()].find((key) => /^sb-.*-auth-token$/.test(key));
  assert.ok(name, "expected a single Supabase auth cookie");
  const value = cookies.get(name);
  assert.ok(value.startsWith("base64-"), "expected the Supabase SSR base64 cookie encoding");
  const session = JSON.parse(Buffer.from(value.slice("base64-".length), "base64url").toString("utf8"));
  session.expires_at = Math.floor(Date.now() / 1000) - 10;
  session.expires_in = 0;
  cookies.set(name, `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`);
  return [...cookies].map(([key, cookieValue]) => `${key}=${cookieValue}`).join("; ");
}

async function login(email) {
  return fetch(`${appOrigin}/api/auth/login`, {
    method: "POST",
    headers: {
      origin: allowedOrigin,
      "content-type": "application/json",
    },
    body: JSON.stringify({ email, password: "test-password" }),
  });
}

async function assertStatus(response, expected) {
  const detail = response.status === expected ? "" : await response.clone().text();
  assert.equal(response.status, expected, detail);
}

before(async () => {
  await startSupabaseMock();
  const port = await getFreePort();
  appOrigin = `http://127.0.0.1:${port}`;
  const testEnv = {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: `${supabaseOrigin}/rest/v1`,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key",
    SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
    NEXT_PUBLIC_SITE_URL: allowedOrigin,
    NEXT_TELEMETRY_DISABLED: "1",
  };
  await runNextCommand(["build"], testEnv);
  const nextPath = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  nextServer = spawn(process.execPath, [nextPath, "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: process.cwd(),
    env: testEnv,
    stdio: "ignore",
  });
  await waitForApp();
});

after(async () => {
  if (nextServer && nextServer.exitCode === null) {
    nextServer.kill();
    await new Promise((resolve) => nextServer.once("exit", resolve));
  }
  if (supabaseServer) await new Promise((resolve) => supabaseServer.close(resolve));
});

test("successful login persists cookies and admits the active session to dashboard", async () => {
  const response = await login("active@pdforbit.test");
  await assertStatus(response, 200);
  let cookies = mergeCookies(response);
  assert.match(cookies, /sb-.*-auth-token/);

  const dashboard = await fetch(`${appOrigin}/dashboard`, {
    headers: { cookie: cookies },
    redirect: "manual",
  });
  assert.equal(dashboard.status, 200);
  assert.match(await dashboard.text(), /Dashboard/);
  assert.ok(authPaths.includes("/auth/v1/user"));
});

test("invalid credentials return an authentication error", async () => {
  const response = await login("invalid@pdforbit.test");
  await assertStatus(response, 401);
  assert.equal((await response.json()).error.message, "Email or password is incorrect.");
});

test("missing and inactive profiles fail closed after Supabase sign-in", async () => {
  const missing = await login("missing@pdforbit.test");
  await assertStatus(missing, 503);
  assert.equal((await missing.json()).error.message, "Account status could not be verified.");

  const inactive = await login("inactive@pdforbit.test");
  await assertStatus(inactive, 403);
  assert.equal((await inactive.json()).error.message, "This account is not active.");
});

test("expired session refreshes through the normalized auth URL and remains dashboard-accessible", async () => {
  const refreshCountBefore = refreshRequests;
  const response = await login("refresh@pdforbit.test");
  await assertStatus(response, 200);
  let cookies = expireAuthCookie(mergeCookies(response));

  const dashboard = await fetch(`${appOrigin}/dashboard`, {
    headers: { cookie: cookies },
    redirect: "manual",
  });
  await assertStatus(dashboard, 200);
  assert.ok(refreshRequests > refreshCountBefore);
  assert.ok(authPaths.includes("/auth/v1/token"));
  cookies = mergeCookies(dashboard, cookies);
  assert.match(cookies, /sb-.*-auth-token/);
});

test("logout clears the session and the protected dashboard redirects afterward", async () => {
  const signedIn = await login("active@pdforbit.test");
  let cookies = mergeCookies(signedIn);
  await assertStatus(signedIn, 200);

  const logout = await fetch(`${appOrigin}/api/auth/logout`, {
    method: "POST",
    headers: { origin: allowedOrigin, cookie: cookies },
  });
  await assertStatus(logout, 200);
  cookies = mergeCookies(logout, cookies);

  const dashboard = await fetch(`${appOrigin}/dashboard`, {
    headers: cookies ? { cookie: cookies } : {},
    redirect: "manual",
  });
  assert.equal(dashboard.status, 307);
  assert.match(dashboard.headers.get("location") ?? "", /\/login\?next=%2Fdashboard/);
});
