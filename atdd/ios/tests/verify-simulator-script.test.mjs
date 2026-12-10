/**
 * Locks the Run 62 failure mode: simctl screenshot exit 22 must not abort
 * the retry loop under `set -euo pipefail`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "verify-simulator.sh");
const script = fs.readFileSync(scriptPath, "utf8");

assert.match(script, /^set -euo pipefail$/m);
assert.match(script, /simctl launch/);
assert.doesNotMatch(
  script,
  /^xcrun simctl io "\$device" screenshot .*$/m,
  "a bare screenshot command would abort the script on the first simctl failure",
);
assert.match(script, /shot=\$\?/);
assert.match(script, /screenshot attempt \$\{attempt\} failed/);
assert.match(script, /continue/);
console.log("verify-simulator-script: screenshot failure retries instead of aborting");
