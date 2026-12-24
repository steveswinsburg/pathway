#!/usr/bin/env node

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceDirectory = path.join(repositoryRoot, "extension");
const distDirectory = path.join(repositoryRoot, "dist");
const packageDirectory = path.join(distDirectory, "package");
const zipPath = path.join(distDirectory, "pathway-edge.zip");

const manifestPath = path.join(sourceDirectory, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
if (!manifest.key) {
  throw new Error("extension/manifest.json must contain a stable public key.");
}

const pemPath = process.env.PATHWAY_EXTENSION_PEM ||
  path.join(process.env.HOME || "", ".pathway", "pathway-signing.pem");
if (!fs.existsSync(pemPath)) {
  throw new Error(`Signing key not found at ${pemPath}. Set PATHWAY_EXTENSION_PEM.`);
}
const openssl = spawnSync("openssl", [
  "pkey",
  "-in",
  pemPath,
  "-pubout",
  "-outform",
  "DER"
], { encoding: null });
if (openssl.status !== 0) {
  throw new Error("The configured private key could not be read by OpenSSL.");
}

const publicDer = openssl.stdout;
if (publicDer.toString("base64") !== manifest.key) {
  throw new Error("The signing key does not match extension/manifest.json.");
}

const hash = crypto.createHash("sha256").update(publicDer).digest();
const idHex = hash.subarray(0, 16).toString("hex");
const extensionId = idHex
  .split("")
  .map((character) => String.fromCharCode(97 + Number.parseInt(character, 16)))
  .join("");

fs.rmSync(distDirectory, { recursive: true, force: true });
fs.mkdirSync(packageDirectory, { recursive: true });
fs.cpSync(sourceDirectory, packageDirectory, { recursive: true });

if (process.platform === "win32") {
  const command = [
    "Compress-Archive",
    "-Path",
    `"${packageDirectory}${path.sep}*"`,
    "-DestinationPath",
    `"${zipPath}"`,
    "-Force"
  ].join(" ");
  const result = spawnSync("powershell.exe", ["-NoProfile", "-Command", command], {
    stdio: "inherit"
  });
  if (result.status !== 0) {
    throw new Error("Could not create the Edge Add-ons ZIP.");
  }
} else {
  const result = spawnSync("zip", ["-qr", zipPath, "."], {
    cwd: packageDirectory,
    stdio: "inherit"
  });
  if (result.status !== 0) {
    throw new Error("Could not create the Edge Add-ons ZIP.");
  }
}

fs.writeFileSync(
  path.join(distDirectory, "publish.json"),
  `${JSON.stringify({
    extensionId,
    package: "pathway-edge.zip",
    manifestVersion: manifest.version,
    zip: zipPath
  }, null, 2)}\n`
);

console.log(`Created ${zipPath}`);
console.log(`Stable extension ID: ${extensionId}`);
