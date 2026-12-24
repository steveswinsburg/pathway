#!/usr/bin/env node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const HOST_NAME = "com.steveswinsburg.pathway";
const browser = process.argv[2];
if (!["edge", "chrome"].includes(browser)) {
  console.error("Usage: node native/install.js <edge|chrome> <extension-id> [other-extension-id...]");
  process.exit(1);
}
const extensionIds = process.argv.slice(3)
  .flatMap((value) => value.split(","))
  .map((value) => value.trim())
  .filter(Boolean);

if (!extensionIds.length) {
  console.error("Usage: node native/install.js <edge|chrome> <extension-id> [other-extension-id...]");
  process.exit(1);
}
for (const extensionId of extensionIds) {
  if (!/^[a-p]{32}$/.test(extensionId)) {
    console.error(`Invalid extension ID: ${extensionId}`);
    process.exit(1);
  }
}

const sourceDirectory = path.dirname(fileURLToPath(import.meta.url));
const sourceHost = path.join(sourceDirectory, "pathway_host.js");
const home = os.homedir();
const browserData = browser === "edge" ? "Microsoft Edge" : "Google/Chrome";
const linuxBrowserData = browser === "edge" ? "microsoft-edge" : "google-chrome";
const registryVendor = browser === "edge" ? "Microsoft\\Edge" : "Google\\Chrome";
let installDirectory;
let manifestDirectory;
if (process.platform === "darwin") {
  installDirectory = path.join(home, ".pathway");
  manifestDirectory = path.join(
    home,
    "Library/Application Support",
    browserData,
    "NativeMessagingHosts"
  );
} else if (process.platform === "win32") {
  installDirectory = path.join(process.env.LOCALAPPDATA || home, "Pathway");
  manifestDirectory = path.join(installDirectory, "NativeMessagingHosts", browser);
} else {
  installDirectory = path.join(home, ".pathway");
  manifestDirectory = path.join(
    home,
    ".config",
    linuxBrowserData,
    "NativeMessagingHosts"
  );
}

fs.mkdirSync(installDirectory, { recursive: true });
fs.mkdirSync(manifestDirectory, { recursive: true });
const installedHost = path.join(installDirectory, "pathway_host.mjs");
fs.copyFileSync(sourceHost, installedHost);

let hostPath;
if (process.platform === "win32") {
  hostPath = path.join(installDirectory, `pathway_host_${browser}.cmd`);
  fs.writeFileSync(
    hostPath,
    `@echo off\r\n"${process.execPath}" "${installedHost}" ${browser} %*\r\n`
  );
} else {
  hostPath = path.join(installDirectory, `pathway_host_${browser}`);
  const quote = (value) => `'${value.replaceAll("'", "'\\''")}'`;
  fs.writeFileSync(
    hostPath,
    `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(installedHost)} ${browser}\n`,
    { mode: 0o700 }
  );
  fs.chmodSync(hostPath, 0o700);
}

const manifest = {
  name: HOST_NAME,
  description: `Pathway ${browser} profile router`,
  path: hostPath,
  type: "stdio",
  allowed_origins: extensionIds.map((id) => `chrome-extension://${id}/`)
};
const manifestPath = path.join(manifestDirectory, `${HOST_NAME}.json`);
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

if (process.platform === "win32") {
  const registryPath = `HKCU\\Software\\${registryVendor}\\NativeMessagingHosts\\${HOST_NAME}`;
  execFileSync("reg.exe", ["add", registryPath, "/ve", "/d", manifestPath, "/f"]);
}

console.log(`Installed native helper at ${hostPath}`);
console.log(`Installed native messaging manifest at ${manifestPath}`);
console.log(`Restart ${browser === "edge" ? "Microsoft Edge" : "Google Chrome"}, then open the Pathway settings page.`);
