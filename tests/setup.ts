// Preloaded once before the whole `bun test` run (see bunfig.toml). Spins up
// a fresh SQLite test database file and the real standalone production
// server against it, so integration tests exercise the actual built app —
// not a dev server, not mocked route handlers — matching how every flow in
// this app was manually verified during development.
import { afterAll } from "bun:test";
import { existsSync, rmSync } from "fs";
import { resolve } from "path";

// Override with TEST_PORT to run several suites side by side; each port gets its own database file.
export const TEST_PORT = Number(process.env.TEST_PORT ?? 3099);

// Absolute path: Prisma resolves relative SQLite paths against schema.prisma,
// which the standalone server can't see. Never the dev/prod database file.
const TEST_DB_PATH = resolve(`prisma/test-${TEST_PORT}.db`);
export const TEST_DATABASE_URL = `file:${TEST_DB_PATH.replaceAll("\\", "/")}`;
export const TEST_BASE_URL = `http://localhost:${TEST_PORT}`;
export const TEST_WEBHOOK_USERNAME = "test-webhook-user";
export const TEST_WEBHOOK_PASSWORD = "test-webhook-password";

const serverEntry = "./.next/standalone/server.js";
if (!existsSync(serverEntry)) {
  throw new Error(
    "Standalone build not found at .next/standalone/server.js — run `bun run build` before " +
      "`bun test`. Integration tests run against the real production build, not the dev server."
  );
}

console.log("[test setup] preparing test database…");
for (const suffix of ["", "-journal", "-wal", "-shm"]) rmSync(TEST_DB_PATH + suffix, { force: true });

const migrate = Bun.spawnSync({
  cmd: ["bunx", "prisma", "migrate", "deploy"],
  env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
  stdout: "pipe",
  stderr: "pipe",
});
if (migrate.exitCode !== 0) {
  throw new Error(`Failed to migrate test database: ${migrate.stderr.toString()}`);
}

console.log("[test setup] starting test server on", TEST_BASE_URL, "…");
const server = Bun.spawn({
  // execPath, not "bun": on Windows "bun" can resolve to an npm .cmd shim, and
  // server.kill() would then kill only the shim, orphaning the real server.
  cmd: [process.execPath, serverEntry],
  env: {
    ...process.env,
    DATABASE_URL: TEST_DATABASE_URL,
    NEXTAUTH_SECRET: "test-secret-not-for-production-use-only-in-tests",
    NEXTAUTH_URL: TEST_BASE_URL,
    POSTMARK_WEBHOOK_USERNAME: TEST_WEBHOOK_USERNAME,
    POSTMARK_WEBHOOK_PASSWORD: TEST_WEBHOOK_PASSWORD,
    PORT: String(TEST_PORT),
    HOSTNAME: "0.0.0.0",
    NODE_ENV: "production",
  },
  stdout: "ignore",
  stderr: "inherit",
});

// The server is a separate process and outlives `bun test` unless killed.
// afterAll in a preload runs once after every test file; it waits for the
// process to exit so the port is free when `bun test` returns. The signal
// handlers cover Ctrl-C and `timeout`, which skip afterAll and "exit".
afterAll(async () => {
  server.kill();
  await server.exited;
});
process.on("exit", () => server.kill());
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.kill();
    process.exit(signal === "SIGINT" ? 130 : 143);
  });
}

async function waitForReady(timeoutMs = 30_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${TEST_BASE_URL}/api/health`);
      if (r.ok) return;
    } catch {
      // Not accepting connections yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Test server did not become ready in time");
}
await waitForReady();
console.log("[test setup] test server ready");
