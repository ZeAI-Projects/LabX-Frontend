import { BrowserRouter } from 'react-router-dom'
import { CipherScreen } from '../components/common/CipherScreen.jsx'
import { ErrorBoundary } from '../components/common/ErrorBoundary.jsx'
import AppProviders from './providers.jsx'
import AppRouter from './router.jsx'
import { SharpProvider } from '../features/companion/components/SharpProvider.jsx'
import { InteractionFeedback } from '../components/common/InteractionFeedback.jsx'
import { LabxTooltips } from '../components/common/LabxTooltips.jsx'
import '../styles/Refinement.css'
import '../styles/GeneralUI.css'
import '../styles/CollectionGrids.css'

export default function App() {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AppProviders>
        <ErrorBoundary>
          <CipherScreen>
            <SharpProvider>
              <InteractionFeedback /><AppRouter /><LabxTooltips />
            </SharpProvider>
          </CipherScreen>
        </ErrorBoundary>
      </AppProviders>
    </BrowserRouter>
  )
}
