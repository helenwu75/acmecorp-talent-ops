import { Route, Routes, useLocation } from 'react-router'
import ErrorBoundary from './components/ErrorBoundary'
import Layout from './components/Layout'
import { Empty } from './components/ui'
import CandidateDetailPage from './pages/CandidateDetail'
import CandidatesPage from './pages/Candidates'
import HiringPlanPage from './pages/HiringPlan'
import OverviewPage from './pages/Overview'
import PeoplePage from './pages/People'
import ReconciliationPage from './pages/Reconciliation'
import ReportsPage from './pages/Reports'
import SourcesPage from './pages/Sources'

export default function App() {
  const { pathname } = useLocation()
  return (
    <Layout>
      <ErrorBoundary key={pathname}>
        <Routes>
          <Route index element={<OverviewPage />} />
          <Route path="reconciliation" element={<ReconciliationPage />} />
          <Route path="reconciliation/:issueId" element={<ReconciliationPage />} />
          <Route path="candidates" element={<CandidatesPage />} />
          <Route path="candidates/:candidateId" element={<CandidateDetailPage />} />
          <Route path="hiring-plan" element={<HiringPlanPage />} />
          <Route path="people" element={<PeoplePage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="sources" element={<SourcesPage />} />
          <Route path="*" element={<Empty title="Page not found" />} />
        </Routes>
      </ErrorBoundary>
    </Layout>
  )
}
