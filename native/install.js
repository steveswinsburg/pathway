#!/usr/bin/env node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const HOST_NAME = "com.steveswinsburg.pathway";
const extensionIds = process.argv.slice(2)
  .flatMap((value) => value.split(","))
  .map((value) => value.trim())
  .filter(Boolean);

if (!extensionIds.length) {
  console.error("Usage: node native/install.js <extension-id> [other-extension-id...]");
  process.exit(1);
}
for (const extensionId of extensionIds) {
  if (!/^[a-p]{32}$/.test(extensionId)) {
    console.error(`Invalid Edge extension ID: ${extensionId}`);
    process.exit(1);
  }
}

const sourceDirectory = path.dirname(fileURLToPath(import.meta.url));
const sourceHost = path.join(sourceDirectory, "pathway_host.js");
const home = os.homedir();
let installDirectory;
let manifestDirectory;
if (process.platform === "darwin") {
  installDirectory = path.join(home, ".pathway");
  manifestDirectory = path.join(
    home,
    "Library/Application Support/Microsoft Edge/NativeMessagingHosts"
  );
} else if (process.platform === "win32") {
  installDirectory = path.join(process.env.LOCALAPPDATA || home, "Pathway");
  manifestDirectory = path.join(installDirectory, "NativeMessagingHosts");
} else {
  installDirectory = path.join(home, ".pathway");
  manifestDirectory = path.join(
    home,
    ".config/microsoft-edge/NativeMessagingHosts"
  );
}

fs.mkdirSync(installDirectory, { recursive: true });
fs.mkdirSync(manifestDirectory, { recursive: true });
const installedHost = path.join(installDirectory, "pathway_host.js");
fs.copyFileSync(sourceHost, installedHost);
fs.chmodSync(installedHost, fs.statSync(installedHost).mode | 0o100);

let hostPath = installedHost;
if (process.platform === "win32") {
  hostPath = path.join(installDirectory, "pathway_host.cmd");
  const nodeExecutable = process.execPath;
  fs.writeFileSync(
    hostPath,
    `@echo off\r\n"${nodeExecutable}" "${installedHost}" %*\r\n`
  );
}

const manifest = {
  name: HOST_NAME,
  description: "Pathway Microsoft Edge profile router",
  path: hostPath,
  type: "stdio",
  allowed_origins: extensionIds.map((id) => `chrome-extension://${id}/`)
};
const manifestPath = path.join(manifestDirectory, `${HOST_NAME}.json`);
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

if (process.platform === "win32") {
  const registryPath = `HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts\\${HOST_NAME}`;
  execFileSync("reg.exe", ["add", registryPath, "/ve", "/d", manifestPath, "/f"]);
}

console.log(`Installed native helper at ${hostPath}`);
console.log(`Installed native messaging manifest at ${manifestPath}`);
console.log("Restart Microsoft Edge, then open the Pathway settings page.");
