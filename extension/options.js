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
    profile: "",
    enabled: true
  };
}

function profileSelectOptions(select, selected = "") {
  select.replaceChildren(new Option("Select a profile", ""));
  for (const profile of profiles) {
    select.add(new Option(profile.name, profile.name));
  }
  if (selected && !profiles.some((profile) => profile.name === selected)) {
    select.add(new Option(`Unknown profile: ${selected}`, selected));
  }
  select.value = selected;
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
  if (incomplete || rules.some((rule) =>
    !profiles.some((profile) => profile.name === rule.profile)
  )) {
    throw new Error("Every rule needs a URL pattern and a known target profile name.");
  }
  await saveSharedConfig({ rules });
}

function renderRules() {
  rulesElement.replaceChildren();
  for (const rule of rules) {
    const element = template.content.firstElementChild.cloneNode(true);
    element.querySelector(".enabled").checked = rule.enabled !== false;
    element.querySelector(".description").value = rule.description || "";
    element.querySelector(".url-pattern").value = rule.urlPattern || "";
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
    throw new Error(response.error || "Could not list browser profiles.");
  }
  profiles = response.profiles;
  const settings = await getLocalSettings();
  const selectedName = profiles.some((profile) => profile.name === settings.currentProfile)
    ? settings.currentProfile
    : "";
  profileSelectOptions(currentProfile, selectedName);
  if (selectedName !== settings.currentProfile) {
    await setLocalSettings({ currentProfile: selectedName });
    if (settings.currentProfile && !selectedName) {
      notify(`Unknown current profile "${settings.currentProfile}"; select this browser profile again.`, "error");
    }
  }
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
    helperStatus.textContent = "Helper unavailable";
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
      (profile) => profile.name === matchingRule.profile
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
    if (!Array.isArray(imported.rules) || imported.rules.some((rule) =>
      !profiles.some((profile) => profile.name === rule.profile)
    )) {
      throw new Error("The file must contain rules with known browser profile names.");
    }
    await saveSharedConfig({ rules: imported.rules });
    rules = imported.rules;
    renderRules();
    notify("Rules imported.");
  } catch (error) {
    notify(error.message, "error");
  } finally {
    event.target.value = "";
  }
});

await initialize();
