import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function sendNativeMessage(message, home, browser = "edge", environment = {}) {
  return new Promise((resolve, reject) => {
    const hostPath = fileURLToPath(
      new URL("../native/pathway_host.js", import.meta.url)
    );
    const child = spawn(process.execPath, [hostPath, browser], {
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, ...(home ? { HOME: home } : {}), ...environment }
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

test("Edge and Chrome rules are stored separately", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "pathway-test-"));
  try {
    assert.deepEqual(
      await sendNativeMessage({ command: "get_config" }, home),
      { ok: true, config: { rules: [] } }
    );
    const config = {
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
    assert.deepEqual(
      await sendNativeMessage({ command: "get_config" }, home, "chrome"),
      { ok: true, config: { rules: [] } }
    );
    const chromeConfig = {
      rules: [{
        urlPattern: "github.com/work/*",
        profile: "Chrome Work",
        enabled: true,
        description: "Chrome-only rule"
      }]
    };
    assert.deepEqual(
      await sendNativeMessage({ command: "set_config", config: chromeConfig }, home, "chrome"),
      { ok: true }
    );
    assert.deepEqual(
      await sendNativeMessage({ command: "get_config" }, home, "chrome"),
      { ok: true, config: chromeConfig }
    );
    assert.deepEqual(
      await sendNativeMessage({ command: "get_config" }, home),
      { ok: true, config }
    );
    const invalid = await sendNativeMessage({
      command: "set_config",
      config: {
        rules: [{ hostPattern: "dev.azure.com", pathPattern: "/*", profile: "Work" }]
      }
    }, home);
    assert.match(invalid.error, /urlPattern, profile, enabled and description/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("profile names resolve within the selected browser and duplicates are rejected", {
  skip: process.platform === "win32"
}, async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "pathway-profiles-"));
  const edgeDirectory = process.platform === "darwin"
    ? path.join(home, "Library/Application Support/Microsoft Edge")
    : path.join(home, ".config/microsoft-edge");
  const chromeDirectory = process.platform === "darwin"
    ? path.join(home, "Library/Application Support/Google/Chrome")
    : path.join(home, ".config/google-chrome");
  try {
    fs.mkdirSync(edgeDirectory, { recursive: true });
    fs.mkdirSync(chromeDirectory, { recursive: true });
    const localState = path.join(edgeDirectory, "Local State");
    fs.writeFileSync(localState, JSON.stringify({
      profile: {
        info_cache: {
          Default: { name: "Personal" },
          "Profile 1": { name: "Work" }
        }
      }
    }));
    assert.deepEqual(
      await sendNativeMessage({ command: "list_profiles" }, home),
      {
        ok: true,
        profiles: [
          { name: "Personal" },
          { name: "Work" }
        ]
      }
    );
    fs.writeFileSync(path.join(chromeDirectory, "Local State"), JSON.stringify({
      profile: { info_cache: { Default: { name: "Chrome Work" } } }
    }));
    assert.deepEqual(
      await sendNativeMessage({ command: "list_profiles" }, home, "chrome"),
      { ok: true, profiles: [{ name: "Chrome Work" }] }
    );
    const chromeUrl = await sendNativeMessage({
      command: "launch",
      profile: "Chrome Work",
      url: "chrome://settings"
    }, home, "chrome");
    assert.match(chromeUrl.error, /Only HTTP and HTTPS/);
    const crossBrowserName = await sendNativeMessage({
      command: "launch",
      profile: "Work",
      url: "chrome://settings"
    }, home, "chrome");
    assert.match(crossBrowserName.error, /Unknown Google Chrome profile name/);
    const invalidUrl = await sendNativeMessage({
      command: "launch",
      profile: "Work",
      url: "edge://settings"
    }, home);
    assert.match(invalidUrl.error, /Only HTTP and HTTPS/);
    const missingName = await sendNativeMessage({
      command: "launch",
      profile: "Unknown",
      url: "edge://settings"
    }, home);
    assert.match(missingName.error, /Unknown Microsoft Edge profile name/);

    fs.writeFileSync(localState, JSON.stringify({
      profile: {
        info_cache: {
          Default: { name: "Work" },
          "Profile 1": { name: "Work" }
        }
      }
    }));
    const duplicate = await sendNativeMessage({ command: "list_profiles" }, home);
    assert.match(duplicate.error, /used more than once/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("launches the selected browser with its own profile directory", {
  skip: process.platform === "win32"
}, async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "pathway-launch-"));
  const bin = path.join(home, "bin");
  fs.mkdirSync(bin);
  try {
    for (const [browser, dataDirectory, executable] of [
      ["edge", process.platform === "darwin"
        ? "Library/Application Support/Microsoft Edge" : ".config/microsoft-edge",
      process.platform === "darwin" ? "open" : "microsoft-edge"],
      ["chrome", process.platform === "darwin"
        ? "Library/Application Support/Google/Chrome" : ".config/google-chrome",
      process.platform === "darwin" ? "open" : "google-chrome"]
    ]) {
      const directory = path.join(home, dataDirectory);
      fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(path.join(directory, "Local State"), JSON.stringify({
        profile: { info_cache: { "Profile 1": { name: "Work" } } }
      }));
      const executablePath = path.join(bin, executable);
      fs.writeFileSync(
        executablePath,
        '#!/bin/sh\nprintf "%s\\n" "$0" "$@" > "$PATHWAY_LAUNCH_LOG"\n',
        { mode: 0o700 }
      );
      const log = path.join(home, `${browser}-launch`);
      assert.deepEqual(await sendNativeMessage({
        command: "launch",
        profile: "Work",
        url: "https://example.com/work"
      }, home, browser, {
        PATH: `${bin}:${process.env.PATH}`,
        PATHWAY_LAUNCH_LOG: log
      }), { ok: true });

      let args;
      for (let attempt = 0; attempt < 40; attempt++) {
        if (fs.existsSync(log)) {
          args = fs.readFileSync(log, "utf8");
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      assert.ok(args, `${browser} launcher did not run`);
      assert.match(args, /--profile-directory=Profile 1/);
      assert.match(args, /https:\/\/example\.com\/work/);
      if (process.platform === "darwin") {
        assert.match(args, browser === "edge" ? /Microsoft Edge/ : /Google Chrome/);
      } else {
        assert.match(args, new RegExp(`${executable}\\n`));
      }
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
