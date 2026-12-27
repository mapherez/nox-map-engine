import test from "node:test";
import assert from "node:assert/strict";
import { publishImage } from "./release-images.mjs";

const release = {
  repository: "Mapherez/nox-map-engine",
  sha: "b".repeat(40),
  ref: "refs/tags/studio-v1.2.3",
};
const viewer = "ghcr.io/mapherez/nox-map-public";
const studio = "ghcr.io/mapherez/nox-map-studio";
const first = "sha256:" + "1".repeat(64);
const second = "sha256:" + "2".repeat(64);

// No network or Docker access. Exercise the same Buildx command sequence as the tag workflow.
function registry() {
  const built = [];
  const tags = new Map();
  const run = (...args) => {
    if (args[0] === "build") {
      const target = args[args.indexOf("--target") + 1];
      assert.deepEqual(args.slice(1, 3), ["--platform", "linux/amd64,linux/arm64"]);
      assert.ok(args.includes("--push"));
      assert.ok(args.includes("org.opencontainers.image.revision=" + release.sha));
      built.push(target);
      tags.set(args[args.indexOf("--tag") + 1], target === "public" ? first : second);
    } else if (args[1] === "inspect") {
      const digest = tags.get(args[2]);
      if (!digest)
        throw Object.assign(new Error("Missing"), {
          stderr: "ERROR: " + args[2] + ": not found\n",
        });
      return JSON.stringify({
        digest,
        manifests: ["arm64", "amd64"].map((architecture) => ({
          platform: { os: "linux", architecture },
        })),
      });
    } else {
      assert.deepEqual(args.slice(0, 3), ["imagetools", "create", "--tag"]);
      const [image, digest] = args[4].split("@");
      assert.ok(args[3].startsWith(image + ":"));
      tags.set(args[3], digest);
    }
  };
  return { built, tags, run };
}

void test("each release builds and promotes only its own image", () => {
  for (const component of ["studio", "public", "engine"]) {
    const { run, tags, built } = registry();
    const image = "ghcr.io/mapherez/nox-map-" + component;
    const digest = component === "public" ? first : second;
    assert.equal(
      publishImage({ ...release, ref: "refs/tags/" + component + "-v1.2.3" }, run),
      image + ":1.2.3@" + digest,
    );
    assert.deepEqual(built, [component]);
    assert.deepEqual(
      [...tags.keys()],
      [image + ":sha-" + release.sha, image + ":1.2.3", image + ":latest"],
    );
  }
});

void test("partial releases resume by SHA and prereleases leave latest alone", () => {
  const { run, tags, built } = registry();
  const version = "1.2.3-rc.2";
  tags.set(viewer + ":sha-" + release.sha, first);
  tags.set(viewer + ":" + version, first);
  tags.set(viewer + ":latest", second);
  const input = { ...release, ref: "refs/tags/studio-v" + version };
  publishImage(input, run);
  publishImage(input, run);
  assert.deepEqual(built, ["studio"]);
  assert.equal(tags.get(viewer + ":latest"), second);
  assert.equal(tags.has(studio + ":latest"), false);
  assert.equal(tags.get(studio + ":" + version), second);
});

void test("a conflicting tag on the selected image fails before pushing anything", () => {
  const { run, tags, built } = registry();
  tags.set(studio + ":1.2.3", first);
  assert.throws(() => publishImage(release, run), /Refusing to overwrite/);
  assert.deepEqual(built, []);
  assert.equal(tags.size, 1);
});

void test("ref mismatch, unknown registry status or incomplete platforms block promotion", () => {
  assert.throws(
    () => publishImage({ ...release, ref: "refs/heads/master" }, assert.fail),
    /exact release/,
  );
  assert.throws(
    () => publishImage({ ...release, ref: "refs/tags/v2.0.0" }, assert.fail),
    /exact release/,
  );
  assert.throws(
    () =>
      publishImage(release, () => {
        throw Object.assign(new Error("Denied"), { stderr: "403 Forbidden" });
      }),
    /Denied/,
  );
  assert.throws(
    () =>
      publishImage(release, () =>
        JSON.stringify({
          digest: first,
          manifests: [{ platform: { os: "linux", architecture: "amd64" } }],
        }),
      ),
    /multi-platform/,
  );
});

void test("a failed Studio build cannot advance either version or latest", () => {
  const { run, tags } = registry();
  assert.throws(
    () =>
      publishImage(release, (...args) => {
        if (args[0] === "build" && args.includes("studio")) throw new Error("Build failed");
        return run(...args);
      }),
    /Build failed/,
  );
  assert.deepEqual([...tags.keys()], []);
});
