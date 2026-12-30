import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SCHEDULED_WORKFLOWS, assessSchedule } from "./watched-workflows.mjs";

test("schedule watch source never disables TLS verification", () => {
  for (const file of [
    "./check-missed-schedules.mjs",
    "./watched-workflows.mjs",
    "./record-alert.mjs",
    "./alert-connection-options.mjs",
  ]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.equal(source.includes("rejectUnauthorized: false"), false);
  }
});

test("scheduled watch list includes Deploy Pages and Publish approved draft", () => {
  const names = SCHEDULED_WORKFLOWS.map((workflow) => workflow.name);
  assert.ok(names.includes("Deploy Pages"));
  assert.ok(names.includes("Publish approved draft"));
  assert.ok(names.includes("Link check"));
  assert.ok(names.includes("Site Quality"));
});

test("a recent scheduled success is neither missed nor stale", () => {
  const workflow = SCHEDULED_WORKFLOWS.find((item) => item.name === "Deploy Pages");
  const now = new Date("2026-12-30T10:30:00Z");
  const findings = assessSchedule({
    workflow,
    now,
    runs: [
      {
        id: 1,
        event: "schedule",
        conclusion: "success",
        html_url: "https://example.invalid/runs/1",
        run_started_at: "2026-12-29T15:26:49Z",
        created_at: "2026-12-29T15:26:49Z",
        updated_at: "2026-12-29T15:27:32Z",
      },
    ],
  });
  assert.deepEqual(findings, []);
});

test("a skipped daily schedule is recorded as missed and stale", () => {
  const workflow = SCHEDULED_WORKFLOWS.find((item) => item.name === "Deploy Pages");
  const now = new Date("2026-12-31T22:00:00Z");
  const findings = assessSchedule({
    workflow,
    now,
    runs: [
      {
        id: 2,
        event: "schedule",
        conclusion: "failure",
        html_url: "https://example.invalid/runs/2",
        run_started_at: "2026-12-29T15:26:49Z",
        created_at: "2026-12-29T15:26:49Z",
        updated_at: "2026-12-29T15:27:32Z",
      },
    ],
  });
  assert.equal(findings.length, 2);
  assert.equal(findings[0].eventKind, "missed_schedule");
  assert.equal(findings[1].eventKind, "stale_schedule");
  assert.match(findings[0].sourceEventId, /^missed:deploy-pages.yml:/);
  assert.match(findings[1].sourceEventId, /^stale:deploy-pages.yml:/);
});

test("an hourly publisher that has gone quiet is recorded", () => {
  const workflow = SCHEDULED_WORKFLOWS.find((item) => item.name === "Publish approved draft");
  const now = new Date("2026-12-30T22:00:00Z");
  const findings = assessSchedule({
    workflow,
    now,
    runs: [
      {
        id: 3,
        event: "schedule",
        conclusion: "success",
        html_url: "https://example.invalid/runs/3",
        run_started_at: "2026-12-30T09:35:26Z",
        created_at: "2026-12-30T09:35:26Z",
        updated_at: "2026-12-30T09:36:00Z",
      },
    ],
  });
  assert.equal(findings.length, 2);
  assert.equal(findings[0].eventKind, "missed_schedule");
  assert.equal(findings[1].eventKind, "stale_schedule");
});

test("no scheduled run at all is missed", () => {
  const workflow = SCHEDULED_WORKFLOWS.find((item) => item.name === "Link check");
  const findings = assessSchedule({
    workflow,
    now: new Date("2026-12-30T10:30:00Z"),
    runs: [],
  });
  assert.equal(findings[0].eventKind, "missed_schedule");
  assert.equal(findings[0].sourceEventId, "missed:link-check.yml:never");
});
