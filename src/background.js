const DEFAULT_PROXY_CONFIG = import.meta.env.VITE_PROXY_CONFIG;
const VPN_CHECK_ALARM_NAME = 'vpn-ip-check';
const VPN_CHECK_INTERVAL_MINUTES = 1;
const PUBLIC_IP_TIMEOUT_MS = 2000;
const VPN_ERROR_CHECK_DEBOUNCE_MS = 5000;
const PAUSED_CHECK_DEBOUNCE_MS = 2000;
const PUBLIC_IP_ENDPOINTS = [
    {
        url: 'https://api.ipify.org?format=json',
        parse: async (response) => {
            const data = await response.json();
            return typeof data.ip === 'string' ? data.ip : null;
        }
    },
    {
        url: 'https://icanhazip.com/',
        parse: async (response) => (await response.text()).trim()
    },
    {
        url: 'https://www.cloudflare.com/cdn-cgi/trace',
        parse: async (response) => {
            const text = await response.text();
            const match = text.match(/^ip=(.+)$/m);
            return match ? match[1].trim() : null;
        }
    }
];
const PUBLIC_IP_DIRECT_HOSTS = PUBLIC_IP_ENDPOINTS.map((endpoint) => new URL(endpoint.url).hostname);

let cachedConfig = null;
let isApplyingProxy = false;
let lastErrorTriggeredCheck = 0;
let lastPausedTriggeredCheck = 0;

function parseProxyConfig(configString) {
    if (!configString) return null;

    const parts = configString.split(':');
    if (parts.length < 2) return null;

    const host = parts[0].trim();
    const port = parts[1].trim();
    const portNumber = Number(port);

    if (!host || !Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
        return null;
    }

    return {
        host,
        port,
        user: (parts[2] || '').trim(),
        pass: parts.slice(3).join(':')
    };
}

function sanitizeDomain(value) {
    return String(value || '')
        .trim()
        .toLowerCase()
        .replace(/^\.+|\.+$/g, '')
        .replace(/[^a-z0-9.-]/g, '');
}

function normalizeExceptions(exceptions = []) {
    return [...new Set(exceptions.map(sanitizeDomain).filter(Boolean))];
}

function safeProxyConfig(config) {
    if (!config) return null;

    return {
        host: config.host.replace(/[^a-zA-Z0-9.-]/g, ''),
        port: config.port.replace(/[^0-9]/g, '')
    };
}

async function clearProxy() {
    await new Promise((resolve) => {
        chrome.proxy.settings.clear({ scope: 'regular' }, resolve);
    });
}

async function setProxy(config, exceptions) {
    const safeConfig = safeProxyConfig(config);
    if (!safeConfig || !safeConfig.host || !safeConfig.port) {
        await clearProxy();
        return false;
    }

    const normalizedExceptions = normalizeExceptions([
        ...PUBLIC_IP_DIRECT_HOSTS,
        ...exceptions
    ]);
    const pacScript = `
function FindProxyForURL(url, host) {
  const exceptions = ${JSON.stringify(normalizedExceptions)};
  const normalizedHost = String(host || '').toLowerCase();

  for (const exception of exceptions) {
    if (dnsDomainIs(normalizedHost, exception) || normalizedHost.endsWith('.' + exception)) {
      return 'DIRECT';
    }
  }

  return 'PROXY ${safeConfig.host}:${safeConfig.port}';
}
`;

    await new Promise((resolve) => {
        chrome.proxy.settings.set({
            value: {
                mode: 'pac_script',
                pacScript: { data: pacScript }
            },
            scope: 'regular'
        }, resolve);
    });

    return true;
}

async function readPublicIpDirect() {
    const attempts = PUBLIC_IP_ENDPOINTS.map(async (endpoint) => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), PUBLIC_IP_TIMEOUT_MS);

        try {
            const response = await fetch(endpoint.url, {
                cache: 'no-store',
                signal: controller.signal
            });

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            const ip = await endpoint.parse(response);
            if (!ip) {
                throw new Error('IP not found in response');
            }

            return ip;
        } finally {
            clearTimeout(timeout);
        }
    });

    try {
        return await Promise.any(attempts);
    } catch (error) {
        console.warn('[VPN] All public IP checks failed:', error.message);
        return null;
    }
}

async function ensureVpnCheckAlarm() {
    const existing = await chrome.alarms.get(VPN_CHECK_ALARM_NAME);
    if (!existing) {
        chrome.alarms.create(VPN_CHECK_ALARM_NAME, {
            delayInMinutes: 1,
            periodInMinutes: VPN_CHECK_INTERVAL_MINUTES
        });
    }
}

async function refreshCachedConfig() {
    const { proxyConfig } = await chrome.storage.local.get(['proxyConfig']);
    cachedConfig = parseProxyConfig(proxyConfig || DEFAULT_PROXY_CONFIG);
}

async function applyDesiredProxy() {
    if (isApplyingProxy) return;
    isApplyingProxy = true;

    try {
        const local = await chrome.storage.local.get([
            'desiredEnabled',
            'proxyConfig',
            'vpnDetected'
        ]);
        const sync = await chrome.storage.sync.get(['sites']);
        const config = parseProxyConfig(local.proxyConfig || DEFAULT_PROXY_CONFIG);

        cachedConfig = config;

        if (!local.desiredEnabled || local.vpnDetected || !config) {
            await clearProxy();
            await chrome.storage.local.set({ isEnabled: false });
            return;
        }

        const applied = await setProxy(config, sync.sites || []);
        await chrome.storage.local.set({ isEnabled: applied });
    } finally {
        isApplyingProxy = false;
    }
}

async function initializeBaselineIp() {
    const { baselinePublicIp } = await chrome.storage.local.get(['baselinePublicIp']);
    if (baselinePublicIp) return baselinePublicIp;

    const currentIp = await readPublicIpDirect();
    if (currentIp) {
        await chrome.storage.local.set({ baselinePublicIp: currentIp, currentPublicIp: currentIp });
    }
    await applyDesiredProxy();
    return currentIp;
}

async function checkExternalVpn() {
    const { desiredEnabled, baselinePublicIp } = await chrome.storage.local.get([
        'desiredEnabled',
        'baselinePublicIp'
    ]);

    if (!desiredEnabled && baselinePublicIp) return;

    const baseIp = baselinePublicIp || await initializeBaselineIp();
    const currentIp = await readPublicIpDirect();

    if (!currentIp) {
        if (desiredEnabled) {
            await chrome.storage.local.set({
                vpnDetected: true,
                currentPublicIp: ''
            });
        }
        await applyDesiredProxy();
        return;
    }

    const vpnDetected = Boolean(baseIp && currentIp !== baseIp);
    await chrome.storage.local.set({
        currentPublicIp: currentIp,
        vpnDetected
    });

    await applyDesiredProxy();
}

chrome.runtime.onInstalled.addListener(async (details) => {
    const existing = await chrome.storage.local.get([
        'isEnabled',
        'desiredEnabled',
        'vpnDetected',
        'proxyConfig'
    ]);

    const updates = {
        desiredEnabled: existing.desiredEnabled ?? existing.isEnabled ?? false,
        isEnabled: false,
        vpnDetected: existing.vpnDetected ?? false
    };

    if (details.reason === 'update' && existing.proxyConfig === DEFAULT_PROXY_CONFIG) {
        await chrome.storage.local.remove('proxyConfig');
    }

    await chrome.storage.local.set(updates);
    await ensureVpnCheckAlarm();
    await initializeBaselineIp();
    await applyDesiredProxy();
});

chrome.runtime.onStartup.addListener(async () => {
    await ensureVpnCheckAlarm();
    await initializeBaselineIp();
    await checkExternalVpn();
});

chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === VPN_CHECK_ALARM_NAME) {
        checkExternalVpn();
    }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== 'checkExternalVpnNow') return false;

    checkExternalVpn()
        .then(() => sendResponse({ ok: true }))
        .catch((error) => {
            console.warn('[VPN] Manual check failed:', error.message);
            sendResponse({ ok: false, error: error.message });
        });

    return true;
});

refreshCachedConfig();
ensureVpnCheckAlarm();
initializeBaselineIp().then(() => applyDesiredProxy());

chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.sites) {
        applyDesiredProxy();
    }

    if (area === 'local') {
        if (changes.proxyConfig) {
            cachedConfig = parseProxyConfig(changes.proxyConfig.newValue || DEFAULT_PROXY_CONFIG);
        }

        if (changes.desiredEnabled) {
            if (changes.desiredEnabled.newValue) {
                checkExternalVpn();
            } else {
                applyDesiredProxy();
            }
            return;
        }

        if (changes.proxyConfig || changes.vpnDetected) {
            applyDesiredProxy();
        }
    }
});

chrome.webRequest.onAuthRequired.addListener(
    (details) => {
        if (details.isProxy && cachedConfig && cachedConfig.user && cachedConfig.pass) {
            return {
                authCredentials: {
                    username: cachedConfig.user,
                    password: cachedConfig.pass
                }
            };
        }
    },
    { urls: ['<all_urls>'] },
    ['blocking']
);

chrome.webRequest.onErrorOccurred.addListener(
    async (details) => {
        if (!details.error || details.type !== 'main_frame') return;

        const now = Date.now();
        if (now - lastErrorTriggeredCheck < VPN_ERROR_CHECK_DEBOUNCE_MS) return;

        const { desiredEnabled, isEnabled } = await chrome.storage.local.get([
            'desiredEnabled',
            'isEnabled'
        ]);

        if (!desiredEnabled || !isEnabled) return;

        lastErrorTriggeredCheck = now;
        checkExternalVpn();
    },
    { urls: ['<all_urls>'] }
);

chrome.webRequest.onBeforeRequest.addListener(
    async (details) => {
        if (details.type !== 'main_frame') return;

        const now = Date.now();
        if (now - lastPausedTriggeredCheck < PAUSED_CHECK_DEBOUNCE_MS) return;

        const { desiredEnabled, isEnabled, vpnDetected } = await chrome.storage.local.get([
            'desiredEnabled',
            'isEnabled',
            'vpnDetected'
        ]);

        if (!desiredEnabled || isEnabled || !vpnDetected) return;

        lastPausedTriggeredCheck = now;
        checkExternalVpn();
    },
    { urls: ['<all_urls>'] }
);
