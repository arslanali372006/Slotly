import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './i18n'
import './styles/tokens.css'
import './styles/globals.css'
import App from './App'
import { APP_NAME } from './config/brand'

document.title = APP_NAME

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('The application root element is missing.')
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
