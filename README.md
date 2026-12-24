# Pathway

Pathway opens links in the correct Google Chrome or Microsoft Edge profile according to URL rules. It is useful when separate accounts share a hostname (for example, different organizations under `dev.azure.com`) but belong in different browser profiles.

Example rules:

| Host and path pattern | Browser profile name |
| --- | --- |
| `dev.azure.com/company-one/*` | `Profile 1` |
| `dev.azure.com/company-two/*` | `Profile 2` |
| `github.com/work-organization/*` | `Profile 3` |

Rules may contain `*` and `?` wildcards. A full `https://` prefix is accepted but not required. The most specific matching rule wins. Patterns may also use a leading `*.` to match a domain and its subdomains.

## What gets installed

Pathway has two parts:

1. The same extension code runs in **each browser profile** you want to route from. It matches URLs locally and remembers which profile it is running in.
2. One shared Node.js native helper is installed **once per computer/user account** and registered separately for each browser you use. It reads that browser's rules and opens a matched URL in another profile of the **same browser**. An extension cannot launch another profile by itself. The helper is not a background service; the browser starts it only when needed.

No URL leaves the computer. Chrome and Edge have separate rule files; the extension loads its browser's rules into each profile's local cache when its settings page opens:

| Browser | macOS / Linux rules file | Windows rules file |
| --- | --- | --- |
| Edge | `~/.pathway/config.json` | `%LOCALAPPDATA%\Pathway\config.json` |
| Chrome | `~/.pathway/chrome-config.json` | `%LOCALAPPDATA%\Pathway\chrome-config.json` |

The installer copies `pathway_host.mjs` into `~/.pathway/` (or `%LOCALAPPDATA%\Pathway\` on Windows) and creates a browser-specific launcher there. It registers a native messaging manifest in the browser's standard host directory:

| Browser | macOS manifest directory | Linux manifest directory | Windows registry key |
| --- | --- | --- | --- |
| Edge | `~/Library/Application Support/Microsoft Edge/NativeMessagingHosts/` | `~/.config/microsoft-edge/NativeMessagingHosts/` | `HKCU\Software\Microsoft\Edge\NativeMessagingHosts\com.steveswinsburg.pathway` |
| Chrome | `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/` | `~/.config/google-chrome/NativeMessagingHosts/` | `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.steveswinsburg.pathway` |

The manifest is named `com.steveswinsburg.pathway.json` (on Windows, it lives under `%LOCALAPPDATA%\Pathway\NativeMessagingHosts\<browser>\`). Unmatched URLs stay in the profile that opened them; normal navigation contacts the helper only when a matching rule points to another profile. Editing JSON directly does **not** refresh browser caches: reopen Pathway settings in each profile of that browser to reload the rules.

Example rules file (or use the settings page to create it):

```json
{
  "rules": [
    {
      "description": "Company One Azure DevOps",
      "urlPattern": "dev.azure.com/company-one/*",
      "profile": "Profile 1",
      "enabled": true
    }
  ]
}
```

## Install

Requirements:
- Microsoft Edge and/or Google Chrome
- Node.js 18+

1. **Install Pathway - Profile Switcher** from Edge Add-ons or the Chrome Web Store in every profile you want to route *from*. You do not need Developer mode. If your organization blocks extension installation, ask your administrator to approve or deploy the store listing; the helper cannot bypass that policy.
2. **Get each browser's published extension ID once.** Open `edge://extensions` in Edge or `chrome://extensions` in Chrome and copy Pathway's 32-character ID. The ID is the same across profiles of one browser, but the two stores may assign different IDs. Do not assume the key-derived unpacked ID in `dist/publish.json` is the published ID.
3. **Install the native helper once per browser you use**, from the root of this repository (the folder containing `native/install.js`). Run the applicable command(s):

   ```sh
   node native/install.js edge <edge-published-extension-id>
   node native/install.js chrome <chrome-published-extension-id>
   ```

   Run only the command(s) for browsers you use; replace each placeholder with that browser's ID (without angle brackets). Each command registers the same helper for the specified browser and only allows its own extension ID. Keep Node.js installed: the launcher uses the Node executable found during installation. Rerun the relevant command if your Node installation moves.
4. **Restart the browser(s).** In each profile with Pathway installed, open its **Extension options** page and choose **This browser profile → Profile name**. Select the name displayed for that profile, not its account email or directory (unless the name itself is the email). The settings page should show **Helper ready**.
5. **Configure rules** in any one profile of each browser, or edit that browser's JSON rules file from the table. Set `profile` to the target profile name in the same browser, exactly as shown in the settings dropdown. Profile names must be unique within that browser; rename duplicates there. If you edit JSON directly, reopen settings in **every** profile of that browser running Pathway to refresh its cached rules. Use the **Rule tester** to confirm a URL's match.

If **Helper ready** does not appear, verify that the ID passed to the installer matches the ID shown by that browser, that Node.js still exists at its installation path, and that its native-host manifest is registered in the location shown above. The helper is local and does not install the extension for you.

## Usage

- A navigation stays in the current profile when no rule matches.
- When a rule points elsewhere, Pathway opens the URL in the target profile and closes the source tab.
- Use **Rule tester** to verify which profile wins for an Azure DevOps or other URL.
- Rules can be disabled without deleting them.
- Use **Export** and **Import** for backups.

## Maintainer: publishing updates

The shared source extension contains a public key for a stable unpacked ID. The Chrome Web Store and Edge Add-ons may each assign a different published ID; register the actual ID of each browser separately.

Build the store package:

```sh
npm run package
```

This creates:

- `dist/pathway-edge.zip` - upload to Microsoft Partner Center
- `dist/pathway-chrome.zip` - upload to the Chrome Web Store Developer Dashboard
- `dist/publish.json` - key-derived unpacked ID and both package names

Both ZIPs contain the same browser-agnostic extension code. Keep the signing key securely and out of Git; it is not included in either ZIP. Store ZIPs can be built without the private key. If you set `PATHWAY_EXTENSION_PEM` to the signing key's location, the packaging script checks that it matches the public key in `extension/manifest.json`.

## Development

Run the rule tests with:

```sh
npm test
```
