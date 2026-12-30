// Fetch schedule evidence without letting later push or dispatch runs hide it.
// GitHub returns at most one page here, so query the latest scheduled run and
// the latest successful run separately.

function githubHeaders(token) {
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "ghost-in-the-models-schedule-watch",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function fetchLatestMainRun({
  repository,
  workflowFile,
  token,
  fetchImpl,
  extraParams,
}) {
  const url = new URL(
    `https://api.github.com/repos/${repository}/actions/workflows/${workflowFile}/runs`,
  );
  url.searchParams.set("branch", "main");
  url.searchParams.set("per_page", "1");
  for (const [key, value] of Object.entries(extraParams)) {
    url.searchParams.set(key, value);
  }
  const response = await fetchImpl(url, { headers: githubHeaders(token) });
  if (!response.ok) {
    throw new Error(`GitHub workflow runs request failed with HTTP ${response.status}`);
  }
  const body = await response.json();
  const runs = Array.isArray(body.workflow_runs) ? body.workflow_runs : [];
  return runs[0] || null;
}

export async function listScheduleEvidence(
  repository,
  workflowFile,
  token,
  fetchImpl = fetch,
) {
  const [lastSchedule, lastSuccess] = await Promise.all([
    fetchLatestMainRun({
      repository,
      workflowFile,
      token,
      fetchImpl,
      extraParams: { event: "schedule" },
    }),
    fetchLatestMainRun({
      repository,
      workflowFile,
      token,
      fetchImpl,
      extraParams: { status: "success" },
    }),
  ]);

  const runs = [];
  const seen = new Set();
  for (const run of [lastSchedule, lastSuccess]) {
    if (!run || seen.has(run.id)) continue;
    seen.add(run.id);
    runs.push(run);
  }
  return runs;
}
