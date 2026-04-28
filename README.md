# Auto-proxy-all-trafic

Auto-proxy-all-trafic is a Chrome extension that routes all browser traffic through a configured proxy, except for domains that you explicitly add to the direct-connection exceptions list.

## What It Does

- Proxies all regular browser traffic through a PAC script.
- Lets you add exception domains that should always connect directly.
- Treats `example.com` as an exception for both `example.com` and all subdomains such as `api.example.com`.
- Stores proxy settings locally and syncs exception domains through `chrome.storage.sync`.
- Pauses the extension proxy when another VPN appears to be active.
- Restores the extension proxy automatically when the public IP returns to the saved baseline and the user switch is still enabled.

## Proxy Behavior

When the extension is enabled and the proxy config is valid, the generated PAC script returns:

- `DIRECT` for configured exception domains.
- `DIRECT` for the public IP check domains used by the VPN heuristic.
- `PROXY host:port` for all other browser traffic.

The extension supports proxy credentials in this format:

```text
IP:port:login:pass
```

Proxy credentials are supplied through `chrome.webRequest.onAuthRequired`.

## VPN Detection

Chrome extensions cannot reliably read the operating system VPN state directly. Auto-proxy-all-trafic uses a public IP heuristic instead.

The extension saves a baseline public IP, then periodically checks the current public IP through HTTPS services:

- `https://api.ipify.org?format=json`
- `https://icanhazip.com/`
- `https://www.cloudflare.com/cdn-cgi/trace`

These check domains are always routed directly by the PAC script. That means the extension no longer has to temporarily clear proxy settings for the whole browser just to measure the public IP.

If the current public IP differs from the baseline, the extension treats this as another VPN being active and clears its own Chrome proxy settings. If the current public IP returns to the baseline, the extension reapplies its proxy when the user switch is still enabled.

If every public IP check fails while proxy mode is desired, the extension pauses its proxy. This avoids leaving the browser stuck behind a broken proxy/VPN chain.

## Fast Recovery Triggers

The extension does not rely only on the one-minute Chrome alarm.

It also runs an immediate VPN check when:

- the popup opens;
- a main-frame page load fails while the extension proxy is active;
- a new main-frame request starts while the extension is paused because of VPN detection.

The public IP checks run in parallel and use a short timeout, so the extension can react faster to VPN/proxy conflicts.

## Build

```bash
npm install
npm run build
```

Create `.env` in the project root if you want a default proxy value:

```env
VITE_PROXY_CONFIG=IP:port:login:pass
```

The build output is written to:

```text
dist/
```

## Install in Chrome

1. Open `chrome://extensions/`.
2. Enable developer mode.
3. Click "Load unpacked".
4. Select the `dist/` folder.

After rebuilding, reload the extension from `chrome://extensions/`.

## Usage

1. Enter proxy settings in `IP:port:login:pass` format.
2. Enable the main switch.
3. Add domains to "Exceptions" when they should bypass the proxy.

Example:

```text
example.com
```

This bypasses the proxy for `example.com` and `*.example.com`.

## Testing

To confirm proxy routing:

1. Enable the extension proxy.
2. Open an IP-check site, such as `https://api.ipify.org`.
3. Confirm that the shown IP is the proxy IP.
4. Add the IP-check domain to exceptions.
5. Reload the page and confirm that the shown IP is now the direct IP.

To inspect internal state:

```js
chrome.storage.local.get(null, console.log)
chrome.storage.sync.get(null, console.log)
chrome.proxy.settings.get({ incognito: false }, console.log)
```

Useful fields:

- `desiredEnabled`: the user switch state.
- `isEnabled`: whether the extension proxy is currently applied.
- `vpnDetected`: whether the public IP heuristic paused the extension proxy.
- `baselinePublicIp`: the saved direct public IP.
- `currentPublicIp`: the latest checked public IP.

## Storage

| Data | Storage | Description |
|---|---|---|
| `desiredEnabled` | `chrome.storage.local` | User's desired switch state |
| `isEnabled` | `chrome.storage.local` | Whether the extension proxy is currently applied |
| `vpnDetected` | `chrome.storage.local` | Whether the public IP heuristic detected another VPN or a network conflict |
| `proxyConfig` | `chrome.storage.local` | Proxy host, port, username, and password |
| `baselinePublicIp` | `chrome.storage.local` | Public IP captured as the direct baseline |
| `currentPublicIp` | `chrome.storage.local` | Last checked public IP |
| `sites` | `chrome.storage.sync` | Direct-connection exceptions |

## Privacy

The extension does not collect personal data and does not send proxy credentials to any project-owned server.

It contacts third-party public IP services for VPN detection. Those requests are used only to compare the current public IP against the saved baseline.

## License

MIT
