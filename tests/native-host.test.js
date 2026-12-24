import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function sendNativeMessage(message, home) {
  return new Promise((resolve, reject) => {
    const hostPath = fileURLToPath(
      new URL("../native/pathway_host.js", import.meta.url)
    );
    const child = spawn(process.execPath, [hostPath], {
      stdio: ["pipe", "pipe", "pipe"],
      env: home ? { ...process.env, HOME: home } : process.env
    });
    const chunks = [];
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.stderr.on("data", (chunk) => process.stderr.write(chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`Native host exited with code ${code}.`));
        return;
      }
      const output = Buffer.concat(chunks);
      const length = output.readUInt32LE(0);
      resolve(JSON.parse(output.subarray(4, 4 + length).toString("utf8")));
    });

    const payload = Buffer.from(JSON.stringify(message));
    const header = Buffer.allocUnsafe(4);
    header.writeUInt32LE(payload.length);
    child.stdin.end(Buffer.concat([header, payload]));
  });
}

test("native host answers a framed ping", async () => {
  assert.deepEqual(await sendNativeMessage({ command: "ping" }), { ok: true });
});

test("missing config has no default and old default is discarded on save", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "pathway-test-"));
  try {
    assert.deepEqual(
      await sendNativeMessage({ command: "get_config" }, home),
      { ok: true, config: { rules: [] } }
    );
    const config = {
      defaultProfile: "Default",
      rules: [{
        urlPattern: "dev.azure.com/org/*",
        profile: "Profile 1",
        enabled: true,
        description: "Organization"
      }]
    };
    assert.deepEqual(
      await sendNativeMessage({ command: "set_config", config }, home),
      { ok: true }
    );
    assert.deepEqual(
      await sendNativeMessage({ command: "get_config" }, home),
      { ok: true, config: { rules: config.rules } }
    );
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
