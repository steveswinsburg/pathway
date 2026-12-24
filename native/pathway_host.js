#!/usr/bin/env node

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function edgeUserDataDirectory() {
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library/Application Support/Microsoft Edge");
  }
  if (process.platform === "win32") {
    return path.join(process.env.LOCALAPPDATA, "Microsoft/Edge/User Data");
  }
  return path.join(os.homedir(), ".config/microsoft-edge");
}

function configDirectory() {
  if (process.platform === "win32") {
    return path.join(process.env.LOCALAPPDATA || os.homedir(), "Pathway");
  }
  return path.join(os.homedir(), ".pathway");
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function normalizeConfig(config) {
  if (!config || !Array.isArray(config.rules)) {
    throw new Error("Pathway configuration must contain a rules array.");
  }
  const rules = config.rules.map((rule) => {
    const urlPattern = rule.urlPattern || (
      rule.hostPattern && rule.pathPattern
        ? `${rule.hostPattern}${rule.pathPattern}`
        : ""
    );
    if (typeof urlPattern !== "string" || typeof rule.profile !== "string") {
      throw new Error("Each rule needs urlPattern and profile strings.");
    }
    return {
      urlPattern,
      profile: rule.profile,
      enabled: rule.enabled !== false,
      description: typeof rule.description === "string"
        ? rule.description
        : rule.name || ""
    };
  });
  return { rules };
}

function readConfig() {
  const configPath = path.join(configDirectory(), "config.json");
  if (!fs.existsSync(configPath)) {
    return { rules: [] };
  }
  return normalizeConfig(readJson(configPath));
}

function writeConfig(config) {
  const normalized = normalizeConfig(config);
  const directory = configDirectory();
  fs.mkdirSync(directory, { recursive: true });
  const configPath = path.join(directory, "config.json");
  const temporaryPath = `${configPath}.tmp`;
  fs.writeFileSync(temporaryPath, `${JSON.stringify(normalized, null, 2)}\n`);
  fs.renameSync(temporaryPath, configPath);
}

function readProfileInfo() {
  const localStatePath = path.join(edgeUserDataDirectory(), "Local State");
  if (!fs.existsSync(localStatePath)) {
    throw new Error(`Microsoft Edge profile data was not found at ${localStatePath}.`);
  }
  const state = readJson(localStatePath);
  const infoCache = state.profile?.info_cache || {};
  return Object.entries(infoCache)
    .map(([directory, details]) => ({
      directory,
      name: details.name || details.gaia_name || directory,
      aliases: [directory, details.name, details.gaia_name]
        .filter((value) => typeof value === "string" && value.length)
    }))
    .sort((left, right) => {
      if (left.directory === "Default") return -1;
      if (right.directory === "Default") return 1;
      return left.name.localeCompare(right.name);
    });
}

function listProfiles() {
  return readProfileInfo().map(({ directory, name }) => ({ directory, name }));
}

function findExecutable(names) {
  for (const name of names) {
    const result = spawnSync("which", [name], { encoding: "utf8" });
    if (result.status === 0) {
      return name;
    }
  }
  return null;
}

function launchEdge(profile, url) {
  const matchingProfiles = readProfileInfo().filter((candidate) =>
    candidate.aliases.some((alias) =>
      alias.toLowerCase() === profile.toLowerCase()
    )
  );
  if (matchingProfiles.length === 0) {
    throw new Error(`Unknown Edge profile directory "${profile}".`);
  }
  if (matchingProfiles.length > 1) {
    throw new Error(`Edge profile name "${profile}" is ambiguous; use its directory name.`);
  }
  const profileDirectory = matchingProfiles[0].directory;
  let protocol;
  try {
    protocol = new URL(url).protocol;
  } catch {
    throw new Error("The routed value is not a valid URL.");
  }
  if (protocol !== "http:" && protocol !== "https:") {
    throw new Error("Only HTTP and HTTPS links can be routed.");
  }

  let executable;
  let args;
  if (process.platform === "darwin") {
    executable = "open";
    args = ["-na", "Microsoft Edge", "--args", `--profile-directory=${profileDirectory}`, url];
  } else if (process.platform === "win32") {
    const candidates = [
      path.join(process.env["PROGRAMFILES(X86)"] || "", "Microsoft/Edge/Application/msedge.exe"),
      path.join(process.env.PROGRAMFILES || "", "Microsoft/Edge/Application/msedge.exe"),
      path.join(process.env.LOCALAPPDATA || "", "Microsoft/Edge/Application/msedge.exe")
    ];
    executable = candidates.find((candidate) => fs.existsSync(candidate));
    if (!executable) {
      throw new Error("Microsoft Edge could not be found.");
    }
    args = [`--profile-directory=${profileDirectory}`, url];
  } else {
    executable = findExecutable(["microsoft-edge", "microsoft-edge-stable"]);
    if (!executable) {
      throw new Error("Microsoft Edge could not be found on PATH.");
    }
    args = [`--profile-directory=${profileDirectory}`, url];
  }

  const child = spawn(executable, args, {
    detached: true,
    stdio: "ignore"
  });
  child.on("error", (error) => {
    console.error(`Pathway failed to launch Edge: ${error.message}`);
  });
  child.unref();
}

function handle(message) {
  switch (message.command) {
    case "ping":
      return { ok: true };
    case "list_profiles":
      return { ok: true, profiles: listProfiles() };
    case "get_config":
      return { ok: true, config: readConfig() };
    case "set_config":
      writeConfig(message.config);
      return { ok: true };
    case "launch":
      launchEdge(message.profile, message.url);
      return { ok: true };
    default:
      throw new Error(`Unknown command "${message.command}".`);
  }
}

function readMessage() {
  return new Promise((resolve, reject) => {
    const lengthBuffer = Buffer.allocUnsafe(4);
    let lengthOffset = 0;
    let messageLength = null;
    let payloadChunks = [];
    let payloadLength = 0;

    const finish = () => {
      try {
        const payload = Buffer.concat(payloadChunks, payloadLength);
        const message = JSON.parse(payload.toString("utf8"));
        if (!message || typeof message !== "object" || Array.isArray(message)) {
          throw new Error("The native message must be an object.");
        }
        resolve(message);
      } catch (error) {
        reject(error);
      }
    };

    process.stdin.on("readable", () => {
      let chunk;
      while ((chunk = process.stdin.read()) !== null) {
        let offset = 0;
        if (messageLength === null) {
          const toCopy = Math.min(4 - lengthOffset, chunk.length);
          chunk.copy(lengthBuffer, lengthOffset, 0, toCopy);
          lengthOffset += toCopy;
          offset = toCopy;
          if (lengthOffset < 4) continue;
          messageLength = lengthBuffer.readUInt32LE(0);
        }
        if (offset < chunk.length) {
          const remaining = messageLength - payloadLength;
          const part = chunk.subarray(offset, offset + remaining);
          payloadChunks.push(part);
          payloadLength += part.length;
        }
        if (payloadLength === messageLength) {
          finish();
          return;
        }
      }
    });
    process.stdin.once("end", () => reject(new Error("Native message ended unexpectedly.")));
    process.stdin.once("error", reject);
  });
}

function writeMessage(message) {
  const payload = Buffer.from(JSON.stringify(message), "utf8");
  const header = Buffer.allocUnsafe(4);
  header.writeUInt32LE(payload.length);
  process.stdout.write(Buffer.concat([header, payload]));
}

try {
  const message = await readMessage();
  writeMessage(handle(message));
} catch (error) {
  writeMessage({ ok: false, error: error.message });
}
