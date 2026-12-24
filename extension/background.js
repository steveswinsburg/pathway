import { findMatchingRule } from "./lib/rules.js";
import {
  getCachedSharedRules,
  getLocalSettings,
  nativeMessage
} from "./lib/storage.js";

const inFlight = new Map();

chrome.webNavigation.onBeforeNavigate.addListener(async (details) => {
  if (details.frameId !== 0) {
    return;
  }

  const settings = await getLocalSettings();
  if (!settings.enabled || !settings.currentProfile) {
    return;
  }

  const key = `${details.tabId}:${details.url}`;
  if (inFlight.has(key)) {
    return;
  }
  inFlight.set(key, true);

  try {
    const rules = await getCachedSharedRules();
    const rule = findMatchingRule(details.url, rules);
    if (!rule || rule.profile.toLowerCase() === settings.currentProfile.toLowerCase()) {
      return;
    }

    const response = await nativeMessage({
      command: "launch",
      url: details.url,
      profile: rule.profile
    });
    if (!response.ok) {
      throw new Error(response.error || "The browser could not launch the target profile.");
    }
    await chrome.tabs.remove(details.tabId);
  } catch (error) {
    console.error(`Pathway could not route ${details.url}:`, error);
  } finally {
    setTimeout(() => inFlight.delete(key), 5_000);
  }
});
