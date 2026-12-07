import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { AuthProvider } from './context/AuthProvider'
import Feedback from './components/Feedback'
import OverflowTooltip from './components/ui/OverflowTooltip'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AuthProvider>
      <Feedback />
      <OverflowTooltip />
      <App />
    </AuthProvider>
  </React.StrictMode>
)
