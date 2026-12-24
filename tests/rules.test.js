import test from "node:test";
import assert from "node:assert/strict";
import { findMatchingRule, hostMatches, pathMatches } from "../extension/lib/rules.js";

test("matches exact hosts and wildcard subdomains", () => {
  assert.equal(hostMatches("dev.azure.com", "DEV.AZURE.COM"), true);
  assert.equal(hostMatches("*.example.com", "a.example.com"), true);
  assert.equal(hostMatches("*.example.com", "example.com"), true);
  assert.equal(hostMatches("*.example.com", "notexample.com"), false);
});

test("matches paths with a trailing wildcard including the base path", () => {
  assert.equal(pathMatches("/org/*", "/org/project"), true);
  assert.equal(pathMatches("/org/*", "/org"), true);
  assert.equal(pathMatches("/org/*", "/another"), false);
});

test("the most specific host and path rule wins", () => {
  const rules = [
    { id: "generic", urlPattern: "*.azure.com/*", profile: "Default" },
    { id: "host", urlPattern: "dev.azure.com/*", profile: "Profile 1" },
    { id: "org", urlPattern: "dev.azure.com/my-org/*", profile: "Profile 2" }
  ];
  const result = findMatchingRule(
    "https://dev.azure.com/my-org/project/_workitems",
    rules
  );
  assert.equal(result.id, "org");
});

test("supports a full URL pattern and legacy split rules", () => {
  const fullUrlRule = {
    id: "full",
    urlPattern: "https://dev.azure.com/my-org/*",
    profile: "Profile 1"
  };
  const legacyRule = {
    id: "legacy",
    hostPattern: "github.com",
    pathPattern: "/work/*",
    profile: "Profile 2"
  };
  assert.equal(
    findMatchingRule("https://dev.azure.com/my-org/project", [fullUrlRule]).id,
    "full"
  );
  assert.equal(
    findMatchingRule("https://github.com/work/repository", [legacyRule]).id,
    "legacy"
  );
});

test("disabled and invalid URLs do not match", () => {
  const rules = [
    { urlPattern: "dev.azure.com/*", profile: "Default", enabled: false }
  ];
  assert.equal(findMatchingRule("https://dev.azure.com/org", rules), null);
  assert.equal(findMatchingRule("edge://extensions", rules), null);
  assert.equal(findMatchingRule("not a URL", rules), null);
});
