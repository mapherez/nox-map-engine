import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

export const config = JSON.parse(
  readFileSync(new URL("./ci-config.json", import.meta.url), "utf8"),
);
const semver =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?$/;

export function versionTag(input) {
  const version = typeof input === "string" ? input.replace(/^v/, "") : "";
  if (!semver.test(version) || /\s/.test(version) || `v${version}`.length > 128) {
    throw new Error("Invalid version. Use X.Y.Z or X.Y.Z-prerelease, without build metadata.");
  }
  return `v${version}`;
}

export function componentTag(component, input) {
  if (!config.components.includes(component)) throw new Error("Choose engine, studio or public.");
  return component + "-" + versionTag(input);
}

export function parseTag(tag) {
  const match = /^(engine|studio|public)-v(.+)$/.exec(tag);
  if (!match || componentTag(match[1], match[2]) !== tag)
    throw new Error("Expected an exact release tag for one component.");
  return { component: match[1], version: match[2] };
}

export function versionFiles(component) {
  if (!config.components.includes(component)) throw new Error("Unknown component.");
  return component === "engine"
    ? config.files
    : [{ path: "package.json", fields: [["atlasVersions", component]] }];
}

// Shared contracts and unknown paths fail closed. Use the same ownership rules for
// pushes, pull requests and proving that an earlier component approval still applies.
function owners(path) {
  const compose = /^compose\.(engine|public|studio)\.yaml$/.exec(path);
  if (compose) return [compose[1]];
  if (/^(docs\/|README\.md$|DEVELOPMENT\.md$)/.test(path)) return [];
  if (
    /^apps\/standalone\/(studio\.html|src\/(studio\/|locales\/studio\.ts))/.test(path) ||
    /^scripts\/pack-studio\.ts$/.test(path)
  )
    return ["studio"];
  if (
    /^apps\/standalone\/(index\.html|public\/|src\/(Viewer\.svelte|Explorer\.svelte|main\.ts|style\.css|bootstrap\.ts|viewer\.ts)$)/.test(
      path,
    ) ||
    path.startsWith("apps/reader/")
  )
    return ["public"];
  if (path.startsWith("apps/standalone/")) return ["studio", "public"];
  if (path === "apps/studio-api.ts") return ["engine", "studio"];
  if (
    /^(apps\/(server|engine)\/|packages\/|scripts\/(verify-packages\.mjs|studio-gis\.ts)$)/.test(
      path,
    )
  )
    return ["engine"];
  return config.components;
}

export function affectedComponents(paths) {
  const affected = new Set(paths.flatMap(owners));
  return config.components.filter((name) => affected.has(name));
}

function changes(root, base, revision) {
  return git(root, "diff", "--no-renames", "--name-only", "-z", base, revision)
    .split("\0")
    .filter(Boolean);
}

export function planCI(root, revision, base, event) {
  if (event === "push") {
    const request = releaseRequest(root, revision);
    if (request && request.sourceSha === base) return { mode: "release", components: [] };
  }
  let components = config.components;
  if (
    ["push", "pull_request"].includes(event) &&
    /^[a-f0-9]{40}$/.test(base) &&
    !/^0+$/.test(base)
  ) {
    try {
      components = affectedComponents(changes(root, base, revision));
    } catch {
      // A force-push may leave the old revision unreachable.
    }
  }
  return { mode: "source", components };
}

export function git(root, ...args) {
  return execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

// Only explicitly listed version fields can be normalized. Dependency versions,
// scripts, file modes, and all other source/build inputs remain part of the gate.
export function renderVersion(contents, spec, version) {
  versionTag(version);
  if (spec.fields) {
    const value = JSON.parse(contents);
    for (const fields of spec.fields) {
      let parent = value;
      for (const key of fields.slice(0, -1)) parent = parent?.[key];
      const key = fields.at(-1);
      if (typeof parent?.[key] !== "string")
        throw new Error(`Missing version field in ${spec.path}.`);
      versionTag(parent[key]);
      parent[key] = version;
    }
    const newline = contents.includes("\r\n") ? "\r\n" : "\n";
    const indent = contents.match(/\n([\t ]+)"/)?.[1] ?? 2;
    return (
      JSON.stringify(value, null, indent).replaceAll("\n", newline) +
      (contents.endsWith("\n") ? newline : "")
    );
  }
  const blocks = contents.split(/(?=^\[)/m);
  const indexes = blocks.flatMap((block, index) => {
    const heading = block.split(/\r?\n/, 1)[0];
    const section = spec.section.startsWith("[") ? spec.section : `[${spec.section}]`;
    return heading === section &&
      (!spec.name || block.match(/^name\s*=\s*"([^"]+)"[ \t]*\r?$/m)?.[1] === spec.name)
      ? [index]
      : [];
  });
  if (indexes.length !== 1) throw new Error(`Expected one version section in ${spec.path}.`);
  const index = indexes[0];
  const pattern = /^(version[ \t]*=[ \t]*")([^"]+)(")/gm;
  const fields = [...blocks[index].matchAll(pattern)];
  if (fields.length !== 1) throw new Error(`Expected one version in ${spec.path}.`);
  versionTag(fields[0][2]);
  blocks[index] = blocks[index].replace(
    pattern,
    (_, prefix, _old, suffix) => prefix + version + suffix,
  );
  return blocks.join("");
}

export function releaseRequest(root, revision, { requireTag = false, expectedTag = "" } = {}) {
  if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error("A full commit SHA is required.");
  const message = git(root, "show", "-s", "--format=%B", revision);
  const markers = message.split("\n").filter((line) => line.startsWith(config.marker));
  if (!markers.length) return null;
  if (markers.length !== 1) throw new Error("Ambiguous release request.");
  const tag = markers[0].slice(config.marker.length + 1);
  const { component, version } = parseTag(tag);
  const files = versionFiles(component);
  if (
    markers[0] !== `${config.marker} ${tag}` ||
    message.split("\n")[0] !== `chore: release ${tag}` ||
    (expectedTag && expectedTag !== tag)
  ) {
    throw new Error("Invalid release marker or subject.");
  }
  const parents = git(root, "show", "-s", "--format=%P", revision).split(" ").filter(Boolean);
  if (parents.length !== 1) throw new Error("A release needs exactly one source parent.");
  const sourceSha = parents[0];
  const records = git(root, "diff", "--raw", "--no-abbrev", "--no-renames", sourceSha, revision)
    .split("\n")
    .filter(Boolean);
  if (!records.length && !config.allowEmpty) throw new Error("A release must change the version.");
  for (const record of records) {
    const [metadata, path] = record.split("\t");
    const [beforeMode, afterMode, , , status] = metadata.slice(1).split(" ");
    if (beforeMode !== afterMode || status !== "M" || !files.some((spec) => spec.path === path)) {
      throw new Error("A release can only change the configured version fields.");
    }
  }
  for (const spec of files) {
    const before = git(root, "show", `${sourceSha}:${spec.path}`);
    const after = git(root, "show", `${revision}:${spec.path}`);
    const expected = renderVersion(before, spec, version);
    const equal = spec.fields
      ? isDeepStrictEqual(JSON.parse(expected), JSON.parse(after))
      : expected === after;
    if (!equal) throw new Error(`Release changed more than the version in ${spec.path}.`);
  }
  if (
    requireTag &&
    (git(root, "cat-file", "-t", `refs/tags/${tag}`) !== "tag" ||
      git(root, "rev-parse", `refs/tags/${tag}^{commit}`) !== revision ||
      git(root, "for-each-ref", "--format=%(contents)", `refs/tags/${tag}`) !== `Release ${tag}`)
  ) {
    throw new Error("The annotated release tag does not match the request.");
  }
  return { tag, component, version, sourceSha };
}

export function ciApproved(run, jobs, sourceSha, repository, component) {
  if (
    run.head_sha !== sourceSha ||
    run.event !== "push" ||
    run.status !== "completed" ||
    run.conclusion !== "success" ||
    run.head_repository?.full_name !== repository ||
    (config.ciBranch && run.head_branch !== config.ciBranch) ||
    run.path?.split("@")[0] !== `.github/workflows/${config.workflow}`
  )
    return false;
  if (!config.components.includes(component)) return false;
  return config.requiredJobs.every((pattern) => {
    const name = pattern.replace("{component}", component);
    const matches = jobs.filter((job) => job.name === name);
    return (
      matches.length === 1 &&
      matches[0].status === "completed" &&
      matches[0].conclusion === "success" &&
      (!matches[0].head_sha || matches[0].head_sha === sourceSha) &&
      (!matches[0].run_id || matches[0].run_id === run.id)
    );
  });
}

export async function findApprovedCI({
  github,
  owner,
  repo,
  sourceSha,
  component,
  root,
  sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
  attempts = 120,
}) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const runs = await github.paginate(github.rest.actions.listWorkflowRuns, {
      owner,
      repo,
      workflow_id: config.workflow,
      head_sha: sourceSha,
      event: "push",
      per_page: 100,
    });
    // A release can arrive before GitHub has indexed the source push.
    let pending = !runs.some(
      (run) =>
        run.head_sha === sourceSha &&
        run.event === "push" &&
        run.head_repository?.full_name === `${owner}/${repo}` &&
        (!config.ciBranch || run.head_branch === config.ciBranch),
    );
    for (const run of runs) {
      if (
        run.head_sha !== sourceSha ||
        run.event !== "push" ||
        run.head_repository?.full_name !== `${owner}/${repo}` ||
        (config.ciBranch && run.head_branch !== config.ciBranch) ||
        run.path?.split("@")[0] !== `.github/workflows/${config.workflow}`
      )
        continue;
      if (run.status !== "completed") {
        pending = true;
        continue;
      }
      if (run.conclusion !== "success") continue;
      const jobs = await github.paginate(github.rest.actions.listJobsForWorkflowRun, {
        owner,
        repo,
        run_id: run.id,
        filter: "latest",
        per_page: 100,
      });
      if (ciApproved(run, jobs, sourceSha, `${owner}/${repo}`, component))
        return { runId: run.id, sourceSha };
      if (
        root &&
        !jobs.some((job) => job.name === "Verify (" + component + ")") &&
        ["CI approved", "Formatting", "CI reuse policy tests"].every((name) =>
          jobs.some((job) => job.name === name && job.conclusion === "success"),
        )
      ) {
        const previous = await earlierApproval({ root, github, owner, repo, component, sourceSha });
        if (previous) return previous;
      }
    }
    if (!pending || attempt === attempts - 1) break;
    await sleep(15000);
  }
  throw new Error(
    `Source ${sourceSha} has no successful push CI approval. Release stopped before building; fix or rerun that source CI, then rerun Release.`,
  );
}

// A later push may have touched only the other UI. Walk first parents and stop
// at the first changed input. Never trust a skipped, failed or unrelated build.
async function earlierApproval({ root, github, owner, repo, component, sourceSha }) {
  const { data } = await github.rest.actions.listWorkflowRuns({
    owner,
    repo,
    workflow_id: config.workflow,
    event: "push",
    branch: config.ciBranch,
    per_page: 100,
  });
  const history = git(root, "rev-list", "--first-parent", "--max-count=101", sourceSha).split("\n");
  for (let i = 1; i < history.length; i++) {
    const [head, parent] = [history[i - 1], history[i]];
    if (
      !releaseRequest(root, head, { requireTag: true }) &&
      affectedComponents(changes(root, parent, head)).includes(component)
    )
      break;
    const run = data.workflow_runs.find((candidate) => candidate.head_sha === parent);
    if (!run) continue;
    const jobs = await github.paginate(github.rest.actions.listJobsForWorkflowRun, {
      owner,
      repo,
      run_id: run.id,
      filter: "latest",
      per_page: 100,
    });
    if (ciApproved(run, jobs, parent, `${owner}/${repo}`, component))
      return { sourceSha: parent, runId: run.id };
    if (jobs.some((job) => job.name === "Verify (" + component + ")")) break;
  }
}

export async function requireApprovedCI({
  github,
  owner,
  repo,
  revision,
  tag = "",
  root = process.cwd(),
  ...options
}) {
  const request = releaseRequest(root, revision, { requireTag: Boolean(tag), expectedTag: tag });
  if (!request) throw new Error("Tag does not identify a version-only release request.");
  let { sourceSha } = request;
  // Skip only verified annotated version commits between consecutive releases.
  for (;;) {
    const prior = releaseRequest(root, sourceSha, { requireTag: true });
    if (!prior) break;
    sourceSha = prior.sourceSha;
  }
  const approval = await findApprovedCI({
    github,
    owner,
    repo,
    sourceSha,
    component: request.component,
    root,
    ...options,
  });
  return { ...approval, component: request.component, version: request.version };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [command, revision, tag] = process.argv.slice(2);
    if (command === "plan") {
      const plan = planCI(process.cwd(), revision, tag, process.env.GITHUB_EVENT_NAME);
      console.log("mode=" + plan.mode);
      console.log("components=" + JSON.stringify(plan.components));
      console.log("full=" + (plan.components.length === config.components.length));
      process.exit(0);
    }
    const request = releaseRequest(process.cwd(), revision, {
      requireTag: command === "verify",
      expectedTag: tag,
    });
    if (command === "classify") console.log(request ? "release" : "full");
    else if (command === "verify" && request) console.log(JSON.stringify(request));
    else throw new Error("Usage: ci-policy.mjs classify SHA | verify SHA TAG");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
