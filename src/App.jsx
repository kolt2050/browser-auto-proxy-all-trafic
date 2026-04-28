import { useEffect, useState } from 'react'
import './App.css'

function normalizeDomain(value) {
    let domain = value.trim().toLowerCase()

    try {
        domain = new URL(domain.includes('://') ? domain : `https://${domain}`).hostname
    } catch {
        domain = domain.split('/')[0]
    }

    return domain.replace(/^\.+|\.+$/g, '')
}

function App() {
    const [desiredEnabled, setDesiredEnabled] = useState(false)
    const [isEnabled, setIsEnabled] = useState(false)
    const [vpnDetected, setVpnDetected] = useState(false)
    const [exceptions, setExceptions] = useState([])
    const [newException, setNewException] = useState('')
    const [proxyConfig, setProxyConfig] = useState('')
    const [proxyFocused, setProxyFocused] = useState(false)
    const [currentPublicIp, setCurrentPublicIp] = useState('')
    const [baselinePublicIp, setBaselinePublicIp] = useState('')

    useEffect(() => {
        chrome.storage.local.get([
            'desiredEnabled',
            'isEnabled',
            'vpnDetected',
            'proxyConfig',
            'currentPublicIp',
            'baselinePublicIp'
        ], (result) => {
            setDesiredEnabled(result.desiredEnabled || false)
            setIsEnabled(result.isEnabled || false)
            setVpnDetected(result.vpnDetected || false)
            setProxyConfig(result.proxyConfig || '')
            setCurrentPublicIp(result.currentPublicIp || '')
            setBaselinePublicIp(result.baselinePublicIp || '')
        })

        chrome.storage.sync.get(['sites'], (result) => {
            setExceptions(result.sites || [])
        })

        chrome.runtime.sendMessage({ type: 'checkExternalVpnNow' }).catch(() => {})

        const handleStorageChange = (changes, area) => {
            if (area === 'local') {
                if (changes.desiredEnabled) setDesiredEnabled(changes.desiredEnabled.newValue || false)
                if (changes.isEnabled) setIsEnabled(changes.isEnabled.newValue || false)
                if (changes.vpnDetected) setVpnDetected(changes.vpnDetected.newValue || false)
                if (changes.proxyConfig) setProxyConfig(changes.proxyConfig.newValue || '')
                if (changes.currentPublicIp) setCurrentPublicIp(changes.currentPublicIp.newValue || '')
                if (changes.baselinePublicIp) setBaselinePublicIp(changes.baselinePublicIp.newValue || '')
            }

            if (area === 'sync' && changes.sites) {
                setExceptions(changes.sites.newValue || [])
            }
        }

        chrome.storage.onChanged.addListener(handleStorageChange)
        return () => chrome.storage.onChanged.removeListener(handleStorageChange)
    }, [])

    const toggleProxy = () => {
        chrome.storage.local.set({ desiredEnabled: !desiredEnabled })
    }

    const handleProxyChange = (event) => {
        const newValue = event.target.value
        setProxyConfig(newValue)
        chrome.storage.local.set({ proxyConfig: newValue })
    }

    const addException = (event) => {
        event.preventDefault()

        const domain = normalizeDomain(newException)
        if (!domain || exceptions.includes(domain)) return

        const updatedExceptions = [...exceptions, domain].sort()
        setExceptions(updatedExceptions)
        chrome.storage.sync.set({ sites: updatedExceptions })
        setNewException('')
    }

    const removeException = (exceptionToRemove) => {
        const updatedExceptions = exceptions.filter(exception => exception !== exceptionToRemove)
        setExceptions(updatedExceptions)
        chrome.storage.sync.set({ sites: updatedExceptions })
    }

    const statusText = vpnDetected
        ? 'Paused: another VPN is active'
        : isEnabled
            ? 'Proxy enabled'
            : desiredEnabled
                ? 'Waiting for proxy'
                : 'Proxy disabled'

    return (
        <div className="container">
            <header>
                <div>
                    <p className="eyebrow">Browser traffic proxy</p>
                    <h1>Auto-proxy-all-trafic</h1>
                </div>

                <label className="switch" title={desiredEnabled ? 'Disable proxy' : 'Enable proxy'}>
                    <input type="checkbox" checked={desiredEnabled} onChange={toggleProxy} />
                    <span className="slider round"></span>
                </label>
            </header>

            <div className={`status-card ${isEnabled ? 'active' : ''} ${vpnDetected ? 'paused' : ''}`}>
                <span className="status-dot"></span>
                <div>
                    <strong>{statusText}</strong>
                    <p>
                        {vpnDetected
                            ? 'The extension will restore its proxy automatically when the public IP returns to the baseline.'
                            : 'All browser traffic uses the proxy except domains listed as direct-connection exceptions.'}
                    </p>
                </div>
            </div>

            <main>
                <section className="config-section">
                    <h2>Proxy</h2>
                    <input
                        type={proxyFocused ? 'text' : 'password'}
                        className="proxy-input"
                        placeholder="IP:port:login:pass"
                        value={proxyConfig}
                        onChange={handleProxyChange}
                        onFocus={() => setProxyFocused(true)}
                        onBlur={() => setProxyFocused(false)}
                    />
                </section>

                <section className="exception-list">
                    <div className="section-title">
                        <h2>Exceptions</h2>
                        <span>{exceptions.length}</span>
                    </div>

                    <div className="scroll-area">
                        {exceptions.length === 0 && (
                            <p className="empty-state">No exceptions</p>
                        )}

                        {exceptions.map(exception => (
                            <div key={exception} className="exception-item">
                                <span>{exception}</span>
                                <button
                                    type="button"
                                    onClick={() => removeException(exception)}
                                    className="btn-remove"
                                    aria-label={`Remove ${exception}`}
                                >
                                    x
                                </button>
                            </div>
                        ))}
                    </div>
                </section>

                <form onSubmit={addException} className="add-exception">
                    <input
                        type="text"
                        placeholder="example.com"
                        value={newException}
                        onChange={(event) => setNewException(event.target.value)}
                    />
                    <button type="submit" className="btn-add">Add</button>
                </form>
            </main>

            <footer>
                <p>IP: {currentPublicIp || '---'} {baselinePublicIp && currentPublicIp !== baselinePublicIp ? '(changed)' : ''}</p>
            </footer>
        </div>
    )
}

export default App
