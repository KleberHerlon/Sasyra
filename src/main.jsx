import React from 'react'
import { createRoot } from 'react-dom/client'
import { AlertTriangle, RotateCw } from 'lucide-react'
import './index.css'
import './i18n'
import App from './App.jsx'
import { applyTheme, getInitialTheme } from './utils/theme'
import { getEnvironmentInfo } from './config/site'

function EnvironmentBadge() {
  const env = getEnvironmentInfo();
  if (env.isProduction) return null;
  return (
    <div
      style={{
        position: 'fixed',
        bottom: 12,
        left: 12,
        zIndex: 99999,
        background: '#7c3aed',
        color: '#ffffff',
        fontFamily: "'Inter', system-ui, sans-serif",
        fontSize: 11,
        fontWeight: 800,
        letterSpacing: '0.06em',
        padding: '6px 12px',
        borderRadius: 999,
        boxShadow: '0 4px 16px rgba(124,58,237,0.4)',
        pointerEvents: 'none',
      }}
    >
      ⚠ AMBIENTE DE TESTES
    </div>
  );
}

// Garante Light Mode padrão ("Clinical Precision") via chave versionada v2
applyTheme(getInitialTheme())

// PWA — registra service worker, força atualização imediata e gerencia install prompt
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const hadController = Boolean(navigator.serviceWorker.controller)
    let refreshing = false
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || refreshing) return
      refreshing = true
      window.location.reload()
    })
    navigator.serviceWorker
      .register(import.meta.env.BASE_URL + 'sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        reg.update().catch(() => {})
      })
      .catch(() => {})
  })
}

import { installChunkRecovery, attemptChunkRecovery } from './utils/chunkRecovery'
installChunkRecovery()

// PWA — detecta prompt de instalação
let deferredPrompt = null
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferredPrompt = e
  window.__sasyraDeferredPrompt = deferredPrompt
})

window.__sasyraInstallPWA = async () => {
  const prompt = window.__sasyraDeferredPrompt
  if (!prompt) return false
  prompt.prompt()
  const result = await prompt.userChoice
  window.__sasyraDeferredPrompt = null
  return result.outcome === 'accepted'
}

// ── Root Error Boundary ────────────────────────────────────────────────
class RootBoundary extends React.Component {
  constructor(props) { super(props); this.state = { hasError: false, error: null } }
  static getDerivedStateFromError(e) { return { hasError: true, error: e } }
  componentDidCatch(e, info) {
    console.error('[SASYRA] Root error:', e, info)
    attemptChunkRecovery(e)
  }
  render() {
    if (!this.state.hasError) return this.props.children
    return (
      <div style={{
        padding: 40, textAlign: 'center', fontFamily: "'Inter', system-ui, sans-serif",
        color: 'var(--text)', background: 'var(--bg)', minHeight: '100vh',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16
      }}>
        <div style={{
          width: 52, height: 52, borderRadius: 14, background: 'var(--redBg)', color: 'var(--red)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--border)'
        }}>
          <AlertTriangle size={26} strokeWidth={1.75} />
        </div>
        <h1 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>Algo deu errado</h1>
        <p style={{ fontSize: 13, color: 'var(--textSub)', margin: 0, maxWidth: 420 }}> O SASYRA encontrou um erro inesperado. Seus registros clínicos permanecem protegidos no navegador.
        </p>
        <button
          onClick={() => { this.setState({ hasError: false }); window.location.reload() }}
          style={{
            background: 'var(--primary)', color: 'var(--primaryText)', border: 'none', borderRadius: 8,
            padding: '10px 20px', fontSize: 13, fontWeight: 600, cursor: 'pointer',
            display: 'inline-flex', alignItems: 'center', gap: 8, fontFamily: 'inherit'
          }}
        >
          <RotateCw size={15} strokeWidth={1.75} /> Recarregar aplicação
        </button>
      </div>
    )
  }
}

const container = document.getElementById('root')
if (!window.__sasyraRoot) {
  window.__sasyraRoot = createRoot(container)
}
window.__sasyraRoot.render(
  <RootBoundary>
    <EnvironmentBadge />
    <App />
  </RootBoundary>
)
