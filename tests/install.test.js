import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

test("installed native hosts run independently without a terminal Node PATH", {
  skip: process.platform === "win32"
}, () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "pathway-install-"));
  const extensionIds = {
    edge: "a".repeat(32),
    chrome: "b".repeat(32)
  };
  try {
    const installer = fileURLToPath(new URL("../native/install.js", import.meta.url));
    for (const browser of ["edge", "chrome"]) {
      const installation = spawnSync(process.execPath, [installer, browser, extensionIds[browser]], {
        env: { ...process.env, HOME: home },
        encoding: "utf8"
      });
      assert.equal(installation.status, 0, installation.stderr);
    }

    for (const browser of ["edge", "chrome"]) {
      const browserData = browser === "edge"
        ? ["Microsoft Edge", "microsoft-edge"]
        : ["Google/Chrome", "google-chrome"];
      const manifestPath = process.platform === "darwin"
        ? path.join(home, "Library/Application Support", browserData[0], "NativeMessagingHosts",
          "com.steveswinsburg.pathway.json")
        : path.join(home, ".config", browserData[1], "NativeMessagingHosts",
          "com.steveswinsburg.pathway.json");
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      assert.deepEqual(manifest.allowed_origins, [`chrome-extension://${extensionIds[browser]}/`]);
      assert.match(manifest.path, new RegExp(`pathway_host_${browser}$`));

      const payload = Buffer.from(JSON.stringify({ command: "ping" }));
      const header = Buffer.alloc(4);
      header.writeUInt32LE(payload.length);
      const response = spawnSync(manifest.path, {
        input: Buffer.concat([header, payload]),
        env: { ...process.env, HOME: home, PATH: "/usr/bin:/bin" }
      });
      assert.equal(response.status, 0, response.stderr.toString());
      const length = response.stdout.readUInt32LE(0);
      assert.deepEqual(
        JSON.parse(response.stdout.subarray(4, 4 + length).toString("utf8")),
        { ok: true }
      );
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
