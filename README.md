# Pathway

Pathway is a Microsoft Edge extension that opens links in the correct Edge
profile according to configured rules. This is useful when using services that require separate accounts but run from the same hostname (e.g. dev.azure.com/TENANT) and when you have those setup in separate browser profiles.

Example rules:

| Host and path pattern | Edge profile |
| --- | --- |
| `dev.azure.com/company-one/*` | `Profile 1` |
| `dev.azure.com/company-two/*` | `Profile 2` |
| `github.com/work-organization/*` | `Profile 3` |

Rules may contain `*` and `?` wildcards. A full `https://` prefix is accepted but not required. The most specific matching rule wins. Patterns may also use a leading `*.` to match a domain and its subdomains.

## Native helper

Browser extensions can't launch a different profile through the standard extension APIs.
Pathway solves this with a local Node.js helper.

The browser extension looks up the config, then sends the URL and target profile directory - the helper then asks Edge to open that URL in the desired profile.

No URL leaves the computer. Rules are stored in `~/.pathway/config.json` (or
`%LOCALAPPDATA%/Pathway/config.json` on Windows), then cached locally for each
Pathway installation. The extension does not contact the native helper during
normal navigation unless a matching rule requires a profile switch.

When no config file exists, the cached config is empty and unmatched links stay
in the profile that opened them.

The central JSON format contains minimal rule objects:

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

## Installing locally

Requirements: Microsoft Edge and Node.js 18 or newer.

1. Open `edge://extensions`.
2. Enable **Developer mode**.
3. Select **Load unpacked** and choose the `extension` directory.
4. Copy the 32-character extension ID displayed for Pathway.
5. From this repository, install the helper:

   ```sh
   node native/install.js <extension-id>
   ```

6. Restart Edge, open the Pathway options page, and select the current Edge
   profile directory.
7. Repeat the first three steps in each Edge profile you want Pathway to route
   between. Use the same unpacked `extension` directory. Each profile gets its
   own extension ID, so run the installer again with that ID:

   ```sh
   node native/install.js <extension-id> <other-profile-extension-id>
   ```

8. In each profile, open Pathway settings and select that profile's directory.
   Add routing rules from any one profile; the helper shares them with all
   installed copies.

When Edge assigns different IDs to the extension in different profiles, pass
all IDs to one installer run as separate arguments or as a comma-separated
list. The installer writes all supplied IDs to the native messaging allowlist.

## Usage

- A navigation stays in the current profile when no rule matches.
- When a rule points elsewhere, Pathway opens the URL in the target profile and
  closes the source tab.
- Use **Rule tester** to verify which profile wins for an Azure DevOps or other
  URL.
- Rules can be disabled without deleting them.
- Use **Export** and **Import** for backups.

## Publishing to the Microsoft Edge Add-ons store

The source extension contains a new public signing key for a stable unpacked
extension ID. Edge Add-ons may assign its own ID when publishing; check the
published listing before registering the native helper.

Build the store package:

```sh
npm run package
```

This creates:

- `dist/pathway-edge.zip` - upload this ZIP to Partner Center
- `dist/publish.json` - stable extension ID and package details

Keep the new private key at `~/.pathway/pathway-signing.pem` private and out of
Git. It is not included in the ZIP. Back it up securely; for a new machine,
set `PATHWAY_EXTENSION_PEM` to its location. The packaging script refuses to
package if the private key does not match the public key in
`extension/manifest.json`. The previous `extension.pem` is not used.

Native messaging for a published submission uses the ID shown by Edge Add-ons.
After publication, run:

```sh
node native/install.js <published-extension-id>
```

When Edge is managed and unpacked loading is blocked, ask the administrator
to approve the published extension ID or deploy the approved store listing.

## Development

Run the rule tests with:

```sh
npm test
```
