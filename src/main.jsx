import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import { applyAppTitle } from '@/lib/appTitle'
import { applyBrandDocumentClasses } from '@/lib/brandShell'
import { migrateLegacyBrowserStorage } from '@/lib/browserStoragePolicy'
import { logPeerJsSecurityWarningsOnce } from '@/lib/webrtcConfig'
import { initNativeShell } from '@/lib/nativePlatform'
import { initPwa } from '@/lib/pwa'
import '@/index.css'
import '@/styles/mobile-polish.css'

applyAppTitle()
applyBrandDocumentClasses()
migrateLegacyBrowserStorage()
logPeerJsSecurityWarningsOnce()
initNativeShell()
initPwa()

ReactDOM.createRoot(document.getElementById('root')).render(
  <App />
)
