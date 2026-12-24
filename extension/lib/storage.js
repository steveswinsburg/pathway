const HOST_NAME = "com.steveswinsburg.pathway";
const LOCAL_DEFAULTS = {
  currentProfile: "",
  enabled: true,
  sharedRules: []
};

export async function getLocalSettings() {
  return chrome.storage.local.get(LOCAL_DEFAULTS);
}

export async function setLocalSettings(settings) {
  await chrome.storage.local.set(settings);
}

export async function getSharedConfig() {
  const response = await nativeMessage({ command: "get_config" });
  if (!response.ok || !Array.isArray(response.config?.rules)) {
    throw new Error(response.error || "The native helper returned invalid rules.");
  }
  await chrome.storage.local.set({ sharedRules: response.config.rules });
  return response.config;
}

export async function getCachedSharedRules() {
  const settings = await getLocalSettings();
  return settings.sharedRules;
}

export async function saveSharedConfig(config) {
  const response = await nativeMessage({
    command: "set_config",
    config: { rules: config.rules }
  });
  if (!response.ok) {
    throw new Error(response.error || "The native helper could not save rules.");
  }
  await chrome.storage.local.set({ sharedRules: config.rules });
}

export async function nativeMessage(message) {
  return chrome.runtime.sendNativeMessage(HOST_NAME, message);
}
