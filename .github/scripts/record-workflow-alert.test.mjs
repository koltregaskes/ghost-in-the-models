import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { alertConnectionOptions } from "./alert-connection-options.mjs";
import { insertAlertEvent } from "./record-alert.mjs";

const recorderPath = fileURLToPath(new URL("./record-workflow-alert.mjs", import.meta.url));

test("recorder sources never disable TLS verification", () => {
  for (const file of [
    "./record-workflow-alert.mjs",
    "./alert-connection-options.mjs",
    "./record-alert.mjs",
  ]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.equal(source.includes("rejectUnauthorized: false"), false);
  }
});

test("connection URL cannot replace verified TLS or read certificate files", () => {
  for (const suffix of [
    "",
    "?sslmode=disable",
    "?sslmode=no-verify",
    "?sslmode=require",
    "?ssl=false",
    "?sslmode=prefer&uselibpqcompat=true",
    "?sslcert=x&sslkey=y&sslrootcert=z",
    "?SSLMODE=disable&sslmode=require&application_name=alert",
  ]) {
    const options = alertConnectionOptions(`postgres://fake:fixture@db.invalid/fixture${suffix}`);
    assert.equal(options.ssl.rejectUnauthorized, true);
    const parsed = new URL(options.connectionString);
    assert.ok([...parsed.searchParams.keys()].every((key) => !/^(ssl|uselibpqcompat)/i.test(key)));
    assert.equal(parsed.hostname, "db.invalid");
    if (suffix.includes("application_name")) {
      assert.equal(parsed.searchParams.get("application_name"), "alert");
    }
  }
});

test("invalid connection URL fails closed", () => {
  assert.throws(() => alertConnectionOptions("fixture-not-a-url"), /Invalid database connection URL/);
  assert.throws(
    () => alertConnectionOptions("https://fake:fixture@db.invalid/db"),
    /Invalid database connection URL protocol/,
  );
});

test("missing connection fails closed", () => {
  const result = spawnSync(process.execPath, [recorderPath], {
    encoding: "utf8",
    env: {
      ...process.env,
      ROOMS_OS_DATABASE_URL: "",
      ALERT_RUN_ID: "123",
      ALERT_REPOSITORY: "fixture/repo",
      ALERT_WORKFLOW: "Deploy Pages",
      ALERT_HTML_URL: "https://example.invalid/runs/123",
      ALERT_OCCURRED_AT: "2026-12-30T10:00:00Z",
    },
  });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /NOT DELIVERED/);
  assert.match(result.stdout, /ROOMS_OS_DATABASE_URL is not set/);
  assert.equal(result.stdout.includes("postgresql://"), false);
});

test("insert uses the run id as the ledger key and dedupes", async () => {
  const queries = [];
  const client = {
    async query(sql, params) {
      queries.push({ sql, params });
      if (queries.length === 1) return { rows: [] };
      return { rows: [{ id: "existing", ingested_at: "fixture-time" }] };
    },
  };
  const result = await insertAlertEvent(client, {
    repository: "fixture/repo",
    sourceEventId: "123",
    eventKind: "workflow_failure",
    title: "Deploy Pages failed",
    summary: "fixture",
    sourceRefType: "github_actions_run",
    sourceUrl: "https://example.invalid/runs/123",
    occurredAt: "2026-12-30T10:00:00Z",
    metadata: { producer: "workflow-failure-alert" },
  });
  assert.equal(result.alertId, "existing");
  assert.equal(result.deduped, true);
  assert.match(queries[0].sql, /ON CONFLICT.*DO NOTHING/s);
  assert.equal(queries[0].params[1], "123");
  assert.equal(queries[0].params[2], "workflow_failure");
});
