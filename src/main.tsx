import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { TogetherPrototype } from './prototypes/together/TogetherPrototype'

// PROTOTYPE switch: /?proto=together
const proto = new URLSearchParams(location.search).get('proto')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {proto === 'together' ? <TogetherPrototype /> : <App />}
  </StrictMode>,
)
