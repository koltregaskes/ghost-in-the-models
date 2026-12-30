// Current main workflows for koltregaskes/ghost-in-the-models.
// Dependabot dynamic workflows are not watched.
// The alert workflows themselves are not watched, so they cannot trigger themselves.

export const WATCHED_WORKFLOW_NAMES = [
  "CSS source contrast",
  "Deploy Pages",
  "Launch acceptance",
  "Link check",
  "Pull request preview",
  "Public output and privacy",
  "Publish approved draft",
  "Release gate (pre-promotion preview check)",
  "Security and external links",
  "SEO contract",
  "Site Quality",
  "pages-build-deployment",
  "Schedule watch",
];

// GitHub often starts these crons several hours late. The gaps below sit
// beyond that delay and still catch a skipped daily run or a publisher that
// goes quiet for half a day.
export const SCHEDULED_WORKFLOWS = [
  {
    name: "Site Quality",
    file: "site-quality.yml",
    cron: "15 6 * * *",
    maxGapHours: 30,
  },
  {
    name: "Deploy Pages",
    file: "deploy-pages.yml",
    cron: "45 6 * * *",
    maxGapHours: 30,
  },
  {
    name: "Link check",
    file: "link-check.yml",
    cron: "30 7 * * *",
    maxGapHours: 30,
  },
  {
    name: "Publish approved draft",
    file: "publish-approved.yml",
    cron: "20 * * * *",
    maxGapHours: 12,
  },
];

export function hoursBetween(later, earlier) {
  return (later.getTime() - earlier.getTime()) / 36e5;
}

function runTime(run, fields) {
  for (const field of fields) {
    if (run[field]) return new Date(run[field]).getTime();
  }
  return 0;
}

function newestRun(runs, predicate, fields) {
  let best = null;
  let bestTime = Number.NEGATIVE_INFINITY;
  for (const run of runs) {
    if (!predicate(run)) continue;
    const time = runTime(run, fields);
    if (time >= bestTime) {
      best = run;
      bestTime = time;
    }
  }
  return best;
}

export function assessSchedule({ workflow, runs, now }) {
  const lastSchedule = newestRun(
    runs,
    (run) => run.event === "schedule",
    ["run_started_at", "created_at"],
  );
  const lastSuccess = newestRun(
    runs,
    (run) => run.conclusion === "success",
    ["updated_at", "run_started_at", "created_at"],
  );
  const findings = [];

  const scheduleAgeHours = lastSchedule
    ? hoursBetween(now, new Date(lastSchedule.run_started_at || lastSchedule.created_at))
    : Number.POSITIVE_INFINITY;
  if (scheduleAgeHours > workflow.maxGapHours) {
    const slot = lastSchedule
      ? lastSchedule.run_started_at || lastSchedule.created_at
      : "never";
    findings.push({
      eventKind: "missed_schedule",
      sourceEventId: `missed:${workflow.file}:${slot}`,
      title: `${workflow.name} schedule missed`,
      occurredAt: now.toISOString(),
      sourceUrl: lastSchedule?.html_url || `https://github.com/${process.env.GITHUB_REPOSITORY || "koltregaskes/ghost-in-the-models"}/actions/workflows/${workflow.file}`,
      summary: lastSchedule
        ? `${workflow.name} has no scheduled run on main since ${slot}. Cron ${workflow.cron}. Gap limit ${workflow.maxGapHours} hours.`
        : `${workflow.name} has no scheduled run on main. Cron ${workflow.cron}. Gap limit ${workflow.maxGapHours} hours.`,
      metadata: {
        workflow: workflow.name,
        workflowFile: workflow.file,
        cron: workflow.cron,
        maxGapHours: workflow.maxGapHours,
        lastScheduleRunId: lastSchedule ? String(lastSchedule.id) : null,
        lastScheduleAt: lastSchedule ? slot : null,
        scheduleAgeHours: Number.isFinite(scheduleAgeHours) ? Number(scheduleAgeHours.toFixed(2)) : null,
      },
    });
  }

  const successAgeHours = lastSuccess
    ? hoursBetween(now, new Date(lastSuccess.updated_at || lastSuccess.run_started_at || lastSuccess.created_at))
    : Number.POSITIVE_INFINITY;
  if (successAgeHours > workflow.maxGapHours) {
    const stamp = lastSuccess
      ? lastSuccess.updated_at || lastSuccess.run_started_at || lastSuccess.created_at
      : "never";
    findings.push({
      eventKind: "stale_schedule",
      sourceEventId: `stale:${workflow.file}:${stamp}`,
      title: `${workflow.name} schedule stale`,
      occurredAt: now.toISOString(),
      sourceUrl: lastSuccess?.html_url || `https://github.com/${process.env.GITHUB_REPOSITORY || "koltregaskes/ghost-in-the-models"}/actions/workflows/${workflow.file}`,
      summary: lastSuccess
        ? `${workflow.name} has no successful run on main since ${stamp}. Cron ${workflow.cron}. Gap limit ${workflow.maxGapHours} hours.`
        : `${workflow.name} has no successful run on main. Cron ${workflow.cron}. Gap limit ${workflow.maxGapHours} hours.`,
      metadata: {
        workflow: workflow.name,
        workflowFile: workflow.file,
        cron: workflow.cron,
        maxGapHours: workflow.maxGapHours,
        lastSuccessRunId: lastSuccess ? String(lastSuccess.id) : null,
        lastSuccessAt: lastSuccess ? stamp : null,
        successAgeHours: Number.isFinite(successAgeHours) ? Number(successAgeHours.toFixed(2)) : null,
      },
    });
  }

  return findings;
}
