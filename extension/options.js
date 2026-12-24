import { findMatchingRule } from "./lib/rules.js";
import {
  getLocalSettings,
  getSharedConfig,
  nativeMessage,
  saveSharedConfig,
  setLocalSettings
} from "./lib/storage.js";

const currentProfile = document.querySelector("#current-profile");
const rulesElement = document.querySelector("#rules");
const template = document.querySelector("#rule-template");
const helperStatus = document.querySelector("#helper-status");
const message = document.querySelector("#message");
let profiles = [];
let rules = [];

function notify(text, type = "success") {
  message.textContent = text;
  message.className = `toast ${type}`;
  setTimeout(() => {
    message.textContent = "";
    message.className = "";
  }, 4_000);
}

function makeRule() {
  return {
    description: "",
    urlPattern: "",
    profile: profiles[0]?.directory || "",
    enabled: true
  };
}

function profileSelectOptions(select, selected = "", emptyLabel = "Select a profile") {
  select.replaceChildren(new Option(emptyLabel, ""));
  for (const profile of profiles) {
    select.add(new Option(`${profile.name} (${profile.directory})`, profile.directory));
  }
  select.value = selected;
  if (!select.value && profiles.length) {
    select.value = profiles[0].directory;
  }
}

function readRulesFromForm() {
  return [...rulesElement.querySelectorAll(".rule")].map((element) => ({
    urlPattern: element.querySelector(".url-pattern").value.trim(),
    profile: element.querySelector(".profile").value,
    enabled: element.querySelector(".enabled").checked,
    description: element.querySelector(".description").value.trim()
  }));
}

async function persistRules() {
  rules = readRulesFromForm();
  const incomplete = rules.some((rule) =>
    !rule.urlPattern || !rule.profile
  );
  if (incomplete) {
    throw new Error("Every rule needs a URL pattern and target profile.");
  }
  await saveSharedConfig({ rules });
}

function renderRules() {
  rulesElement.replaceChildren();
  for (const rule of rules) {
    const element = template.content.firstElementChild.cloneNode(true);
    element.querySelector(".enabled").checked = rule.enabled !== false;
    element.querySelector(".description").value =
      rule.description || rule.name || "";
    element.querySelector(".url-pattern").value = rule.urlPattern ||
      (rule.hostPattern && rule.pathPattern
        ? `${rule.hostPattern}${rule.pathPattern}`
        : "");
    profileSelectOptions(element.querySelector(".profile"), rule.profile);
    element.querySelector(".delete-rule").addEventListener("click", async () => {
      element.remove();
      try {
        await persistRules();
        notify("Rule deleted.");
      } catch (error) {
        notify(error.message, "error");
        renderRules();
      }
    });
    element.addEventListener("change", async () => {
      try {
        await persistRules();
        notify("Rules saved.");
      } catch (error) {
        notify(error.message, "error");
      }
    });
    rulesElement.append(element);
  }
}

async function refreshProfiles() {
  const response = await nativeMessage({ command: "list_profiles" });
  if (!response.ok) {
    throw new Error(response.error || "Could not list Edge profiles.");
  }
  profiles = response.profiles;
  const settings = await getLocalSettings();
  profileSelectOptions(currentProfile, settings.currentProfile);
  helperStatus.textContent = `Helper ready - ${profiles.length} profiles`;
  helperStatus.className = "status success";
  renderRules();
}

async function initialize() {
  try {
    await refreshProfiles();
    const config = await getSharedConfig();
    rules = config.rules;
    renderRules();
  } catch (error) {
    const settings = await getLocalSettings();
    profileSelectOptions(currentProfile, settings.currentProfile);
    rules = settings.sharedRules;
    renderRules();
    helperStatus.textContent = "Install the native helper";
    helperStatus.className = "status error";
    notify(error.message, "error");
  }
}

currentProfile.addEventListener("change", async () => {
  await setLocalSettings({ currentProfile: currentProfile.value });
  notify(currentProfile.value ? "This profile is configured." : "Profile cleared.");
});

document.querySelector("#refresh-profiles").addEventListener("click", async () => {
  try {
    await refreshProfiles();
    notify("Profiles refreshed.");
  } catch (error) {
    notify(error.message, "error");
  }
});

document.querySelector("#add-rule").addEventListener("click", () => {
  rules.push(makeRule());
  renderRules();
  rulesElement.lastElementChild.querySelector(".url-pattern").focus();
});

document.querySelector("#test-rule").addEventListener("click", () => {
  const input = document.querySelector("#test-url").value.trim();
  const result = document.querySelector("#test-result");
  const matchingRule = findMatchingRule(input, readRulesFromForm());
  if (!input) {
    result.textContent = "Enter a URL first.";
    result.className = "status error";
  } else if (matchingRule) {
    const selectedProfile = profiles.find(
      (profile) => profile.directory === matchingRule.profile
    );
    result.textContent = `Opens in ${selectedProfile?.name || matchingRule.profile} using "${matchingRule.description || "Undescribed rule"}".`;
    result.className = "status success";
  } else {
    result.textContent = "No rule matches; the link stays in the current profile.";
    result.className = "status warning";
  }
});

document.querySelector("#export-rules").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({
    rules: readRulesFromForm()
  }, null, 2)], {
    type: "application/json"
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "pathway-rules.json";
  link.click();
  URL.revokeObjectURL(link.href);
});

document.querySelector("#import-rules").addEventListener("click", () => {
  document.querySelector("#import-file").click();
});

document.querySelector("#import-file").addEventListener("change", async (event) => {
  const [file] = event.target.files;
  if (!file) {
    return;
  }
  try {
    const imported = JSON.parse(await file.text());
    if (!Array.isArray(imported.rules)) {
      throw new Error("That file does not contain a rules array.");
    }
    const importedConfig = normalizeImportedConfig(imported);
    await saveSharedConfig(importedConfig);
    rules = importedConfig.rules;
    renderRules();
    notify("Rules imported.");
  } catch (error) {
    notify(error.message, "error");
  } finally {
    event.target.value = "";
  }
});

function normalizeImportedConfig(imported) {
  if (!Array.isArray(imported.rules)) {
    throw new Error("That file does not contain a rules array.");
  }
  return {
    rules: imported.rules.map((rule) => ({
      urlPattern: rule.urlPattern || (
        rule.hostPattern && rule.pathPattern
          ? `${rule.hostPattern}${rule.pathPattern}`
          : ""
      ),
      profile: rule.profile || "",
      enabled: rule.enabled !== false,
      description: rule.description || rule.name || ""
    }))
  };
}

await initialize();
