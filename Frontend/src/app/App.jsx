import React, { useEffect } from 'react'
import AppRoutes from './routes'
import ErrorBoundary from '../components/ErrorBoundary'
import { setupKeyboardDetection } from '../shared/utils/keyboard'

// Visit Restaurant client-side entry point application container
function App() {
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;

    if (typeof window.__dismissVistPreloader === 'function') {
      window.__dismissVistPreloader();
    }

    return setupKeyboardDetection();
  }, []);

  return (
    <ErrorBoundary>
      <AppRoutes />
    </ErrorBoundary>
  )
}

export default App
