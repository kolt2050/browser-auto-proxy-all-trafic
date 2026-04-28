# Chrome Web Store Submission Notes

Use this document as copy-ready text for the Chrome Web Store Developer Dashboard.

## Extension Package

Upload the production ZIP generated from the `dist/` folder:

```text
auto-proxy-all-trafic.zip
```

## Privacy Policy URL

After enabling GitHub Pages for the `docs/` folder, use:

```text
https://kolt2050.github.io/browser-auto-proxy-all-trafic/privacy-policy.html
```

## Short Description

```text
Proxy all browser traffic through a configured proxy, with direct-connection exceptions and automatic VPN conflict detection.
```

## Detailed Description

```text
Auto-proxy-all-trafic routes browser traffic through your configured proxy and lets you add domains that should connect directly. Exception domains apply to the domain and its subdomains.

The extension can pause its proxy when another VPN appears to be active. It uses a public IP comparison heuristic: public IP check domains are routed directly by the PAC script, then the extension compares the current public IP with the saved baseline. If the IP changes or public IP checks fail because of a proxy/VPN conflict, the extension clears its own Chrome proxy settings. When the public IP returns to the baseline and the user switch is still enabled, the extension restores the proxy automatically.

Proxy settings and credentials are stored only in Chrome extension storage. The extension does not collect personal data and does not send proxy credentials to any project-owned server.
```

## Single Purpose Statement

```text
The extension has one purpose: route browser traffic through a user-configured proxy while allowing direct-connection exceptions and pausing the extension proxy when another VPN or proxy conflict is detected.
```

## Permission Justifications

### `proxy`

```text
Required to configure Chrome proxy settings with a PAC script that routes browser traffic through the user-configured proxy and direct-connects exception domains.
```

### `storage`

```text
Required to store proxy settings, proxy credentials, the user switch state, VPN detection state, public IP status, and exception domains.
```

### `webRequest`

```text
Required to detect main-frame network/proxy failures and trigger faster VPN conflict checks.
```

### `webRequestAuthProvider`

```text
Required to provide proxy username and password credentials when the configured proxy requires authentication.
```

### `alarms`

```text
Required to run periodic VPN conflict checks while the extension is installed.
```

### Host permission: `<all_urls>`

```text
Required because proxy authentication and main-frame network error detection must work across all browser destinations.
```

## Data Usage Disclosure

The extension stores the following data in Chrome extension storage:

- proxy host, port, username, and password;
- user switch state;
- exception domains;
- VPN detection state;
- baseline and current public IP values used for VPN conflict detection.

Suggested disclosure:

```text
The extension stores proxy configuration, proxy credentials, user switch state, exception domains, and public IP status in Chrome extension storage. This data is used only to configure proxy routing and detect VPN/proxy conflicts. The extension does not sell, transfer, or use this data for advertising, analytics, or unrelated purposes.
```

## Third-Party Requests Disclosure

```text
The extension requests third-party public IP services over HTTPS to compare the current public IP with the saved baseline public IP. These requests are used only for VPN/proxy conflict detection. Proxy credentials are not sent to these services by extension code.
```

Current public IP services:

- `https://api.ipify.org?format=json`
- `https://icanhazip.com/`
- `https://www.cloudflare.com/cdn-cgi/trace`

## Remote Code Disclosure

```text
No remote code is loaded or executed. The extension only performs HTTPS requests to public IP services and treats the responses as data for VPN conflict detection.
```

## Privacy Practices Summary

```text
Auto-proxy-all-trafic does not collect personal data for tracking or advertising. It stores configuration data locally in Chrome extension storage and uses third-party public IP services only to detect VPN/proxy conflicts.
```
