import { execFileSync } from "node:child_process";
import { parseTag } from "./ci-policy.mjs";

function buildx(...args) {
  const inspecting = args[1] === "inspect";
  return execFileSync("docker", ["buildx", ...args], {
    encoding: "utf8",
    stdio: inspecting ? "pipe" : "inherit",
  });
}

function inspect(run, ref) {
  let manifest;
  try {
    manifest = JSON.parse(run("imagetools", "inspect", ref, "--format", "{{json .Manifest}}"));
  } catch (error) {
    // Only an explicit registry miss means the tag is free. Never swallow login or network errors.
    const message = String(error.stderr ?? "").trim();
    if (message.endsWith(ref + ": not found") || /: 404 Not Found$/i.test(message)) return null;
    throw error;
  }
  const platforms = new Set(
    manifest.manifests?.map(({ platform }) => platform?.os + "/" + platform?.architecture),
  );
  if (
    !/^sha256:[a-f0-9]{64}$/.test(manifest.digest) ||
    !platforms.has("linux/amd64") ||
    !platforms.has("linux/arm64")
  ) {
    throw new Error("Missing multi-platform manifest for " + ref);
  }
  return manifest.digest;
}

// Publish one approved target. A retry reuses its SHA without touching sibling images.
export function publishImage({ repository, sha, ref }, run = buildx) {
  if (
    !/^[\w.-]+\/[\w.-]+$/.test(repository) ||
    !/^[a-f0-9]{40}$/.test(sha) ||
    !ref.startsWith("refs/tags/")
  )
    throw new Error("Expected an exact release tag and commit.");
  const { component, version } = parseTag(ref.slice("refs/tags/".length));
  const owner = repository.split("/")[0].toLowerCase();
  const image = "ghcr.io/" + owner + "/nox-map-" + component;
  const commit = image + ":sha-" + sha;
  const tag = image + ":" + version;
  let digest = inspect(run, commit);
  const existing = inspect(run, tag);
  if (existing && existing !== digest) throw new Error("Refusing to overwrite " + tag);
  if (!digest) {
    run(
      "build",
      "--platform",
      "linux/amd64,linux/arm64",
      "--target",
      component,
      "--label",
      "org.opencontainers.image.source=https://github.com/" + repository,
      "--label",
      "org.opencontainers.image.version=" + version,
      "--label",
      "org.opencontainers.image.revision=" + sha,
      "--tag",
      commit,
      "--push",
      ".",
    );
    digest = inspect(run, commit);
    if (!digest) throw new Error("Missing image " + commit);
  }
  if (!existing) {
    run("imagetools", "create", "--tag", tag, image + "@" + digest);
    if (inspect(run, tag) !== digest) throw new Error("Unexpected release digest for " + tag);
  }
  if (!version.includes("-"))
    run("imagetools", "create", "--tag", image + ":latest", image + "@" + digest);
  return tag + "@" + digest;
}
