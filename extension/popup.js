import { getLocalSettings, setLocalSettings } from "./lib/storage.js";

const status = document.querySelector("#status");
const enabled = document.querySelector("#enabled");

const settings = await getLocalSettings();
enabled.checked = settings.enabled;
status.textContent = settings.currentProfile
  ? `Current profile: ${settings.currentProfile}`
  : "Choose this browser profile in settings.";
status.className = `status ${settings.currentProfile ? "success" : "warning"}`;

enabled.addEventListener("change", async () => {
  await setLocalSettings({ enabled: enabled.checked });
});

document.querySelector("#open-options").addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});
