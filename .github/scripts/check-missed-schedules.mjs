import { insertAlertEvent, redact, withAlertClient, writeSummary } from "./record-alert.mjs";
import { SCHEDULED_WORKFLOWS, assessSchedule } from "./watched-workflows.mjs";

function detailLines() {
  return [
    `- Repository: ${process.env.GITHUB_REPOSITORY || ""}`,
    `- Checked at: ${new Date().toISOString()}`,
  ];
}

async function listMainRuns(repository, workflowFile, token) {
  const url = new URL(
    `https://api.github.com/repos/${repository}/actions/workflows/${workflowFile}/runs`,
  );
  url.searchParams.set("branch", "main");
  url.searchParams.set("per_page", "30");
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "ghost-in-the-models-schedule-watch",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(url, { headers });
  if (!response.ok) {
    throw new Error(`GitHub workflow runs request failed with HTTP ${response.status}`);
  }
  const body = await response.json();
  return Array.isArray(body.workflow_runs) ? body.workflow_runs : [];
}

if (!process.env.ROOMS_OS_DATABASE_URL) {
  writeSummary("NOT DELIVERED: missed or stale schedule alert", [
    "Reason: ROOMS_OS_DATABASE_URL is not set on this repository.",
    "",
    ...detailLines(),
    "",
    "Route: public.rooms_os_alert_events in rooms-os-cloud-postgres / neondb.",
    "This workflow does not open a GitHub Issue. Issues stay disabled.",
  ]);
  process.exit(1);
}

const repository = process.env.GITHUB_REPOSITORY;
if (!repository) {
  writeSummary("NOT DELIVERED: missed or stale schedule alert", [
    "Reason: GITHUB_REPOSITORY is not set.",
    "",
    ...detailLines(),
  ]);
  process.exit(1);
}

const now = process.env.ALERT_NOW ? new Date(process.env.ALERT_NOW) : new Date();
if (Number.isNaN(now.getTime())) {
  writeSummary("NOT DELIVERED: missed or stale schedule alert", [
    "Reason: ALERT_NOW is not a valid timestamp.",
    "",
    ...detailLines(),
  ]);
  process.exit(1);
}

try {
  const findings = [];
  for (const workflow of SCHEDULED_WORKFLOWS) {
    const runs = await listMainRuns(repository, workflow.file, process.env.GITHUB_TOKEN || "");
    findings.push(...assessSchedule({ workflow, runs, now }).map((finding) => ({
      ...finding,
      workflow,
    })));
  }

  if (findings.length === 0) {
    writeSummary("CLEAR: scheduled workflows are within their gap limits", [
      ...detailLines(),
      ...SCHEDULED_WORKFLOWS.map(
        (workflow) => `- ${workflow.name}: cron ${workflow.cron}, gap limit ${workflow.maxGapHours} hours`,
      ),
    ]);
    process.exit(0);
  }

  const delivered = [];
  await withAlertClient(async (client) => {
    for (const finding of findings) {
      const result = await insertAlertEvent(client, {
        repository,
        sourceEventId: finding.sourceEventId,
        eventKind: finding.eventKind,
        title: finding.title,
        summary: finding.summary,
        sourceRefType: "github_actions_schedule",
        sourceUrl: finding.sourceUrl,
        occurredAt: finding.occurredAt,
        metadata: {
          repository,
          ...finding.metadata,
          linearIssue: "KOL-6328",
          route: "rooms_os_alert_events",
          producer: "schedule-watch",
          issuesEnabled: false,
        },
      });
      delivered.push({ finding, result });
    }
  });

  writeSummary("DELIVERED: missed or stale schedule alert", [
    ...detailLines(),
    "",
    ...delivered.map(({ finding, result }) =>
      `- ${finding.title}: alert ${result.alertId}${result.deduped ? " (deduped)" : ""}`,
    ),
    "",
    "Route: public.rooms_os_alert_events. Reader: public.rooms_os_alert_feed_v.",
  ]);
} catch (error) {
  writeSummary("NOT DELIVERED: missed or stale schedule alert", [
    `Reason: ${redact(error)}`,
    "",
    ...detailLines(),
  ]);
  process.exit(1);
}
