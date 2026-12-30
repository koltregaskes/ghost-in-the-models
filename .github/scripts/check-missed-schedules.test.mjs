import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { listScheduleEvidence } from "./schedule-runs.mjs";
import { SCHEDULED_WORKFLOWS, assessSchedule } from "./watched-workflows.mjs";

test("schedule watch source never disables TLS verification", () => {
  for (const file of [
    "./check-missed-schedules.mjs",
    "./schedule-runs.mjs",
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

test("later non-schedule runs cannot hide a healthy scheduled run", () => {
  const workflow = SCHEDULED_WORKFLOWS.find((item) => item.name === "Deploy Pages");
  const now = new Date("2026-12-30T10:30:00Z");
  const laterPushRuns = Array.from({ length: 30 }, (_, index) => ({
    id: 100 + index,
    event: "push",
    conclusion: "failure",
    html_url: `https://example.invalid/runs/${100 + index}`,
    run_started_at: "2026-12-30T09:00:00Z",
    created_at: "2026-12-30T09:00:00Z",
    updated_at: "2026-12-30T09:01:00Z",
  }));
  const findings = assessSchedule({
    workflow,
    now,
    runs: [
      ...laterPushRuns,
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

test("schedule evidence queries the latest scheduled and successful runs separately", async () => {
  const requested = [];
  const scheduled = {
    id: 1,
    event: "schedule",
    conclusion: "success",
    html_url: "https://example.invalid/runs/1",
    run_started_at: "2026-12-29T15:26:49Z",
    created_at: "2026-12-29T15:26:49Z",
    updated_at: "2026-12-29T15:27:32Z",
  };
  const fetchImpl = async (url) => {
    requested.push(String(url));
    const parsed = new URL(url);
    const event = parsed.searchParams.get("event");
    const status = parsed.searchParams.get("status");
    const workflowRuns = event === "schedule" || status === "success" ? [scheduled] : [];
    return {
      ok: true,
      status: 200,
      json: async () => ({ workflow_runs: workflowRuns }),
    };
  };

  const runs = await listScheduleEvidence(
    "koltregaskes/ghost-in-the-models",
    "deploy-pages.yml",
    "token",
    fetchImpl,
  );
  assert.equal(requested.length, 2);
  assert.ok(requested.some((url) => url.includes("event=schedule") && url.includes("per_page=1")));
  assert.ok(requested.some((url) => url.includes("status=success") && url.includes("per_page=1")));
  assert.equal(runs.length, 1);
  assert.equal(runs[0].id, 1);

  const workflow = SCHEDULED_WORKFLOWS.find((item) => item.name === "Deploy Pages");
  const findings = assessSchedule({
    workflow,
    now: new Date("2026-12-30T10:30:00Z"),
    runs,
  });
  assert.deepEqual(findings, []);
});
