import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  config,
  affectedComponents,
  planCI,
  git,
  versionTag,
  renderVersion,
  releaseRequest,
  ciApproved,
  findApprovedCI,
  requireApprovedCI,
} from "./ci-policy.mjs";

const source = fileURLToPath(new URL("../", import.meta.url));
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "ci-reuse-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, "init", "-b", "main");
  for (const [key, value] of Object.entries({
    "user.name": "CI Test",
    "user.email": "ci@example.invalid",
    "commit.gpgsign": "false",
    "core.hooksPath": join(root, "no-hooks"),
  }))
    git(root, "config", key, value);
  for (const spec of config.files) {
    const path = join(root, spec.path);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, readFileSync(join(source, spec.path)));
  }
  writeFileSync(join(root, "source.txt"), "source\n");
  git(root, "add", ".");
  git(root, "commit", "-m", "source");
  const sourceSha = git(root, "rev-parse", "HEAD");
  return {
    root,
    sourceSha,
    commit({ extra = false, mode = false, marker = true } = {}) {
      for (const spec of config.files) {
        const path = join(root, spec.path);
        writeFileSync(path, renderVersion(readFileSync(path, "utf8"), spec, "99.0.0"));
      }
      if (extra) writeFileSync(join(root, "source.txt"), "changed\n");
      git(root, "add", ".");
      if (mode) git(root, "update-index", "--chmod=+x", "package.json");
      const body = marker ? `${config.marker} engine-v99.0.0` : "ordinary change";
      git(root, "commit", "-m", "chore: release engine-v99.0.0", "-m", body);
      return git(root, "rev-parse", "HEAD");
    },
  };
}

void test("release proof accepts only configured version changes and a matching annotated tag", (t) => {
  const f = fixture(t),
    revision = f.commit();
  assert.deepEqual(releaseRequest(f.root, revision), {
    tag: "engine-v99.0.0",
    component: "engine",
    version: "99.0.0",
    sourceSha: f.sourceSha,
  });
  assert.throws(() => releaseRequest(f.root, revision, { requireTag: true }));
  git(f.root, "tag", "engine-v99.0.0");
  assert.throws(() => releaseRequest(f.root, revision, { requireTag: true }));
  git(f.root, "tag", "-d", "engine-v99.0.0");
  git(f.root, "tag", "-a", "engine-v99.0.0", "-m", "Release engine-v99.0.0");
  assert.equal(
    releaseRequest(f.root, revision, { requireTag: true, expectedTag: "engine-v99.0.0" }).sourceSha,
    f.sourceSha,
  );
  assert.throws(() => releaseRequest(f.root, revision, { expectedTag: "engine-v99.0.1" }));
});

void test("source changes, executable mode changes and manifest script changes cannot reuse CI", (t) => {
  for (const option of [{ extra: true }, { mode: true }]) {
    const f = fixture(t);
    assert.throws(() => releaseRequest(f.root, f.commit(option)));
  }
  const f = fixture(t);
  f.commit();
  const path = join(f.root, "package.json"),
    value = JSON.parse(readFileSync(path));
  value.scripts = { injected: "echo changed" };
  writeFileSync(path, JSON.stringify(value));
  git(f.root, "add", ".");
  git(f.root, "commit", "--amend", "--no-edit");
  assert.throws(() => releaseRequest(f.root, git(f.root, "rev-parse", "HEAD")));
});

void test("ordinary commits run full CI and versions reject malformed SemVer", (t) => {
  const f = fixture(t);
  assert.equal(releaseRequest(f.root, f.sourceSha), null);
  assert.equal(releaseRequest(f.root, f.commit({ marker: false })), null);
  for (const v of ["1.2", "1.02.0", "1.2.3+build", "1.2.3\n", "1.2.3-01"])
    assert.throws(() => versionTag(v));
  assert.equal(versionTag("1.2.3-rc.1"), "v1.2.3-rc.1");
});

function evidence(sourceSha = "a".repeat(40)) {
  const repository = "example/project";
  const run = {
    id: 42,
    head_sha: sourceSha,
    head_branch: config.ciBranch ?? "main",
    event: "push",
    status: "completed",
    conclusion: "success",
    head_repository: { full_name: repository },
    path: `.github/workflows/${config.workflow}`,
  };
  const jobs = (config.requiredJobs ?? ["CI approved"]).map((name) => ({
    name: name.replace("{component}", "engine"),
    status: "completed",
    conclusion: "success",
    head_sha: sourceSha,
    run_id: 42,
  }));
  return { sourceSha, repository, run, jobs };
}

void test("a tagged release needs both Docker jobs from the parent commit on master", async (t) => {
  const f = fixture(t);
  const revision = f.commit();
  const tag = "engine-v99.0.0";
  git(f.root, "tag", "-a", tag, "-m", "Release " + tag);
  const { run, jobs } = evidence(f.sourceSha);
  const github = {
    rest: { actions: { listWorkflowRuns: "runs", listJobsForWorkflowRun: "jobs" } },
    paginate: async (endpoint, query) => {
      if (endpoint === "jobs") return jobs;
      assert.equal(query.head_sha, f.sourceSha);
      return [run];
    },
  };
  const options = {
    github,
    root: f.root,
    owner: "example",
    repo: "project",
    revision,
    tag,
    attempts: 1,
  };
  assert.deepEqual(await requireApprovedCI(options), {
    sourceSha: f.sourceSha,
    runId: run.id,
    component: "engine",
    version: "99.0.0",
  });
  jobs.find((job) => job.name === "Docker (arm64)").conclusion = "skipped";
  await assert.rejects(requireApprovedCI(options), /no successful push CI/);
});

void test("approval requires successful unskipped jobs for the exact push, repository and workflow", () => {
  const { run, jobs, sourceSha, repository } = evidence();
  assert.equal(ciApproved(run, jobs, sourceSha, repository, "engine"), true);
  for (const patch of [
    { event: "pull_request" },
    { event: "workflow_dispatch" },
    { head_branch: "not-master" },
    { head_sha: "b".repeat(40) },
    { conclusion: "failure" },
    { status: "in_progress" },
    { path: ".github/workflows/other.yml" },
    { head_repository: { full_name: "fork/project" } },
  ])
    assert.equal(ciApproved({ ...run, ...patch }, jobs, sourceSha, repository, "engine"), false);
  for (const conclusion of ["skipped", "failure", "cancelled"]) {
    assert.equal(
      ciApproved(
        run,
        [{ ...jobs[0], conclusion }, ...jobs.slice(1)],
        sourceSha,
        repository,
        "engine",
      ),
      false,
    );
  }
  assert.equal(ciApproved(run, [], sourceSha, repository, "engine"), false);
  for (const name of ["Docker (amd64)", "Docker (arm64)", "Formatting", "Verify (engine)"]) {
    const incomplete = jobs.filter((job) => job.name !== name);
    assert.equal(ciApproved(run, incomplete, sourceSha, repository, "engine"), false);
  }
  assert.equal(ciApproved(run, [...jobs, jobs[0]], sourceSha, repository, "engine"), false);
});

void test("pending source CI is awaited; failed CI stops release without rerunning tests", async () => {
  const { run, jobs, sourceSha } = evidence();
  let count = 0,
    waits = 0;
  const github = {
    rest: { actions: { listWorkflowRuns: "runs", listJobsForWorkflowRun: "jobs" } },
    paginate: async (endpoint) => (endpoint === "jobs" ? jobs : ++count === 1 ? [] : [run]),
  };
  const options = {
    github,
    owner: "example",
    repo: "project",
    sourceSha,
    component: "engine",
    attempts: 2,
    sleep: async () => {
      waits++;
    },
  };
  assert.deepEqual(await findApprovedCI(options), { runId: 42, sourceSha });
  assert.equal(waits, 1);
  run.conclusion = "failure";
  await assert.rejects(findApprovedCI(options), /no successful push CI/);
});

void test("source pushes select only affected components and reject missing component evidence", (t) => {
  const f = fixture(t);
  const revision = f.commit();
  assert.deepEqual(planCI(f.root, revision, f.sourceSha, "push"), {
    mode: "release",
    components: [],
  });
  assert.deepEqual(planCI(f.root, revision, "0".repeat(40), "push").components, config.components);
  assert.deepEqual(affectedComponents(["apps/standalone/src/studio/studio.css"]), ["studio"]);
  assert.deepEqual(affectedComponents(["apps/standalone/src/style.css"]), ["public"]);
  assert.deepEqual(affectedComponents(["packages/renderer-openlayers/src/index.ts"]), ["engine"]);
  assert.deepEqual(affectedComponents(["apps/standalone/src/base.css"]), ["studio", "public"]);
  assert.deepEqual(affectedComponents(["compose.public.yaml", "apps/server/store.ts"]), [
    "engine",
    "public",
  ]);
  assert.deepEqual(affectedComponents(["docs/studio.md"]), []);
  assert.deepEqual(affectedComponents(["package-lock.json"]), config.components);
  const { run, jobs, sourceSha, repository } = evidence();
  assert.equal(ciApproved(run, jobs, sourceSha, repository, "studio"), false);
});

void test("only unaffected components can reuse evidence from an older source push", async (t) => {
  const f = fixture(t);
  const old = evidence(f.sourceSha);
  for (const [path, allowed] of [
    ["compose.public.yaml", true],
    ["compose.engine.yaml", false],
  ]) {
    writeFileSync(join(f.root, path), "services: {}\n");
    git(f.root, "add", path);
    git(f.root, "commit", "-m", "deployment changes");
    const sha = git(f.root, "rev-parse", "HEAD");
    const current = evidence(sha);
    const jobs = current.jobs.filter((j) => j.name !== "Verify (engine)");
    const api = async () => ({ data: { workflow_runs: [old.run] } });
    const github = {
      rest: { actions: { listWorkflowRuns: api, listJobsForWorkflowRun: "jobs" } },
      paginate: async (endpoint, query) =>
        endpoint === api
          ? [{ ...current.run, id: 44 }]
          : query.run_id === 44
            ? jobs.map((j) => ({ ...j, run_id: 44 }))
            : old.jobs,
    };
    const check = findApprovedCI({
      github,
      owner: "example",
      repo: "project",
      root: f.root,
      sourceSha: sha,
      component: "engine",
      attempts: 1,
    });
    if (allowed) assert.deepEqual(await check, { sourceSha: f.sourceSha, runId: 42 });
    else await assert.rejects(check, /no successful push CI/);
  }
});
