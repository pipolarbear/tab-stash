// Extension version handling shared by the build and manifest checks.
//
// `package.json.version` is the single source of truth.  Both source manifests
// omit `version`; the build injects the package version into each built
// manifest.
//
// Extension versions must be 1-4 dot-separated integers, each 0-65535 with no
// leading zeros.  This is Chrome's rule; Firefox accepts the same values, so
// validating against it keeps one set of manifests valid for both.

import {readFileSync} from "node:fs";
import {join} from "node:path";

export const VERSION_RE = /^(0|[1-9]\d*)(\.(0|[1-9]\d*)){0,3}$/;

export function isValidExtensionVersion(version) {
  if (typeof version !== "string" || !VERSION_RE.test(version)) return false;
  return version.split(".").every(part => Number(part) <= 65535);
}

export function readPackageVersion(root) {
  return JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
}

export function assertPackageVersion(root) {
  const version = readPackageVersion(root);
  if (!isValidExtensionVersion(version)) {
    throw new Error(
      `package.json version "${version}" is not a valid extension version ` +
        "(1-4 dot-separated integers, each 0-65535, no leading zeros)",
    );
  }
  return version;
}
