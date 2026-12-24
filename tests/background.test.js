import test from "node:test";
import assert from "node:assert/strict";

test("unmatched URLs do not call the native helper", async () => {
  let navigate;
  let nativeCalls = 0;
  let removedTabs = 0;
  let sharedRules = [{
    urlPattern: "dev.azure.com/work/*",
    profile: "Other work",
    enabled: true
  }];
  globalThis.chrome = {
    webNavigation: {
      onBeforeNavigate: { addListener: (listener) => { navigate = listener; } }
    },
    storage: {
      local: {
        get: async (defaults) => ({
          ...defaults,
          currentProfile: "Work",
          sharedRules
        })
      }
    },
    runtime: {
      sendNativeMessage: async () => { nativeCalls++; return { ok: true }; }
    },
    tabs: {
      remove: async () => { removedTabs++; }
    }
  };
  try {
    await import("../extension/background.js");
    await navigate({
      frameId: 0,
      tabId: 1,
      url: "https://dev.azure.com/personal/project"
    });
    assert.equal(nativeCalls, 0);
    assert.equal(removedTabs, 0);
    sharedRules = [{
      urlPattern: "dev.azure.com/work/*",
      profile: "work",
      enabled: true
    }];
    await navigate({
      frameId: 0,
      tabId: 2,
      url: "https://dev.azure.com/work/project"
    });
    assert.equal(nativeCalls, 0);
    assert.equal(removedTabs, 0);
  } finally {
    delete globalThis.chrome;
  }
});
