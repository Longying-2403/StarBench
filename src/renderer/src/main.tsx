import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { PluginUiProvider } from './PluginUi.tsx'
import { presentUiText } from '../../shared/ui-text.ts'
import './styles.css'

// Everything this page looks up is for the person in front of it (ui-text.ts).
presentUiText()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PluginUiProvider>
      <App />
    </PluginUiProvider>
  </StrictMode>
)
