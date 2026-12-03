import { BackControl } from '../components/common/BackControl.jsx'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../hooks/use_auth.js'
import { OnboardingLayout } from '../components/layout/OnboardingLayout.jsx'
import { AppShell } from '../components/layout/AppShell.jsx'
import { FeaturePlaceholder } from '../components/common/FeaturePlaceholder.jsx'
import { useProjects } from '../features/projects/hooks/use_projects.js'
import { ASSESSMENT_QUESTIONS, validateAssessmentStep } from '../features/assessment/services/mock_assessment.js'
import { legacyJoinRoadmapUrl } from '../features/roadmap/services/join_roadmap_navigation.js'
import { getLoginDestination } from '../utils/onboarding.js'
import { REVIEW_DEMO_ID } from '../features/authentication/services/review_demo_config.js'
import { getCompanionRoadmapRoute, getCompanionUrl } from '../features/companion/services/companion_navigation.js'
import { ROADMAP_VISUAL_JOINED_DATA, ROADMAP_VISUAL_MY_DATA } from '../features/projects/services/roadmap_visual_mock_data.js'
import { getMockProjectMission } from '../features/roadmap/services/mock_roadmap.js'
import { completeMockAssessment, readMockAssessment, saveMockAssessmentDraft } from '../features/projects/services/mock_assessment_store.js'

const lazyPage = (load, name) => lazy(() => load().then((module) => ({ default: module[name] })))
const IntroVideo = lazyPage(() => import('../features/authentication/pages/IntroVideo.jsx'), 'IntroVideo')
const Register = lazyPage(() => import('../features/authentication/pages/Register.jsx'), 'Register')
const Login = lazyPage(() => import('../features/authentication/pages/Login.jsx'), 'Login')
const VerifyEmail = lazyPage(() => import('../features/authentication/pages/VerifyEmail.jsx'), 'VerifyEmail')
const RoleOnboarding = lazyPage(() => import('../features/authentication/pages/RoleOnboarding.jsx'), 'RoleOnboarding')
const ForgotPassword = lazyPage(() => import('../features/authentication/pages/ForgotPassword.jsx'), 'ForgotPassword')
const ResetPassword = lazyPage(() => import('../features/authentication/pages/ResetPassword.jsx'), 'ResetPassword')
const AssessmentWizard = lazyPage(() => import('../features/assessment/pages/AssessmentWizard.jsx'), 'AssessmentWizard')
const AssessmentResult = lazyPage(() => import('../features/assessment/pages/AssessmentResult.jsx'), 'AssessmentResult')
const OnboardingComplete = lazyPage(() => import('../features/dashboard/pages/OnboardingComplete.jsx'), 'OnboardingComplete')
const ChatsPage = lazyPage(() => import('../features/companion/pages/ChatsPage.jsx'), 'ChatsPage')
const RoadmapPage = lazyPage(() => import('../features/roadmap/pages/RoadmapPage.jsx'), 'RoadmapPage')
const AchievementsPage = lazyPage(() => import('../features/achievements/pages/AchievementsPage.jsx'), 'AchievementsPage')
const LeaderboardPage = lazyPage(() => import('../features/leaderboard/pages/LeaderboardPage.jsx'), 'LeaderboardPage')
const EventsPage = lazyPage(() => import('../features/events/pages/EventsPage.jsx'), 'EventsPage')
const ProfilePage = lazyPage(() => import('../features/profile/pages/ProfilePage.jsx'), 'ProfilePage')
const SocialPage = lazyPage(() => import('../features/social/pages/SocialPage.jsx'), 'SocialPage')
const ProjectsPage = lazyPage(() => import('../features/projects/pages/ProjectsPage.jsx'), 'ProjectsPage')
const NewProjectPage = lazyPage(() => import('../features/projects/pages/NewProjectPage.jsx'), 'NewProjectPage')
const JoinedRoadmapRoute = lazyPage(() => import('../features/roadmap/pages/JoinedRoadmaps.jsx'), 'JoinedRoadmapRoute')

function EntryRoute() {
  const { user, isAuthenticated } = useAuth()
  return <Navigate to={isAuthenticated ? getLoginDestination(user) : '/login'} replace />
}

function ProtectedLayout() {
  const { user, isAuthenticated } = useAuth()
  if (!isAuthenticated) return <Navigate to="/login" replace />
  return <OnboardingLayout key={user.id}><Outlet /></OnboardingLayout>
}

function ProtectedAppLayout() {
  const { isAuthenticated } = useAuth()
  const location = useLocation()
  if (!isAuthenticated) return <Navigate to="/login" replace />
  const params = new URLSearchParams(location.search)
  if (getCompanionRoadmapRoute(location.pathname) && params.has('companion')) {
    return <Navigate to={getCompanionUrl({ ...location, projectId: params.get('project'), tab: params.get('companion'), prompt: params.get('prompt') })} replace />
  }
  return <AppShell><Outlet /></AppShell>
}

function FounderFeature() {
  const { user } = useAuth()
  return user.role === 'founder' ? <FeaturePlaceholder /> : <Navigate to="/dashboard" replace />
}

function SocialPreview() {
  const { user } = useAuth()
  return user.id === REVIEW_DEMO_ID ? <SocialPage /> : <FeaturePlaceholder />
}

function FounderOnly({ children }) {
  const { user } = useAuth()
  return user.role === 'founder' ? children : <Navigate to="/dashboard" replace />
}

function LegacyJoinRoadmapRoute() {
  const { search, hash } = useLocation()
  return <Navigate to={`${legacyJoinRoadmapUrl(search)}${hash}`} replace />
}

function LegacyCompanionRoute() {
  const { search } = useLocation()
  const params = new URLSearchParams(search)
  return <Navigate to={getCompanionUrl({ projectId: params.get('project'), ownerId: params.get('owner'), chatId: params.get('chat'), tab: params.get('tab'), prompt: params.get('prompt') })} replace />
}

// Keep existing assessment bookmarks useful as assessments move under projects.
function LegacyAssessmentRoute({ result = false }) {
  const { user } = useAuth()
  const { projects } = useProjects()
  if (user.role === 'mentor') return <Navigate to="/onboarding/mentor" replace />
  if (user.role !== 'founder') return <Navigate to="/dashboard" replace />
  const completed = projects.find(project => project.assessment_completed)
  const destination = result
    ? completed ? `/roadmap/${completed.id}/result` : '/roadmap'
    : '/roadmap/new'
  return <Navigate to={destination} replace />
}

function ProjectRoute({ view }) {
  const { user } = useAuth()
  const { projectId } = useParams()
  const { projects } = useProjects()
  if (user.role !== 'founder') return <Navigate to="/dashboard" replace />
  const project = projects.find(entry => entry.id === projectId)
  if (!project) return (
    <section className="glass-card" style={{ maxWidth: 600, margin: '40px auto', padding: 24 }}>
      <BackControl label="All projects" to="/roadmap" />
      <h1>Project not found</h1>
      <p style={{ margin: '16px 0' }}>This project may have been deleted or belongs to another account.</p>
    </section>
  )
  const base = `/roadmap/${project.id}`
  if (view === 'assessment') {
    return project.assessment_completed
      ? <Navigate to={`${base}/result`} replace />
      : <AssessmentWizard key={project.id} project={project} />
  }
  const canReview = view === 'result' && ASSESSMENT_QUESTIONS.every((_, index) => !validateAssessmentStep(project.draft.answers, index + 1))
  if (!project.assessment_completed && !canReview) return <Navigate to={`${base}/assessment`} replace />
  return view === 'result'
    ? <AssessmentResult key={project.id} project={project} result={project.assessment_result} />
    : <RoadmapPage key={project.id} project={project} />
}

function MockRoadmapRoute() {
  const { user } = useAuth()
  const { projectId } = useParams()
  const project = [...ROADMAP_VISUAL_MY_DATA, ...ROADMAP_VISUAL_JOINED_DATA].find((entry) => entry.id === projectId)
  if (!project) return <Navigate to="/roadmap" replace />
  const assessment = readMockAssessment(project.id)
  if (project.visualCollection === 'my' && project.status === 'pending' && !assessment.completed) {
    return <Navigate to={`/roadmap/demo/${encodeURIComponent(project.id)}/assessment`} replace />
  }
  const memberView = project.visualCollection === 'joined'
  const createdBy = memberView ? project.created_by : user.full_name
  const assignedMission = memberView ? getMockProjectMission(project) : null
  return <RoadmapPage key={`${user.id}:${project.id}`} project={{
    ...project,
    ...(assessment.completed ? { status: 'ready', assessment_completed: true, assessment_result: assessment.result, domain: assessment.result?.domain || project.domain } : {}),
    owner_id: user.id,
    created_by: createdBy,
    founderName: createdBy,
    memberView,
    assignedMissionId: assignedMission?.id,
    visualDemo: true,
  }} />
}

function MockAssessmentRoute({ summary = false }) {
  const { projectId } = useParams()
  const project = ROADMAP_VISUAL_MY_DATA.find((entry) => entry.id === projectId)
  if (!project) return <Navigate to="/roadmap" replace />
  return <MockAssessmentContent key={project.id} project={project} summary={summary} />
}

function MockAssessmentContent({ project, summary }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [assessment, setAssessment] = useState(() => readMockAssessment(project.id))
  const roadmapPath = `/roadmap/demo/${encodeURIComponent(project.id)}`
  const assessmentPath = `${roadmapPath}/assessment`
  const resultPath = `${roadmapPath}/result`
  if (assessment.completed) return <Navigate to={roadmapPath} replace />
  const projectWithDraft = {
    ...project,
    owner_id: user.id,
    created_by: user.full_name,
    draft: assessment.draft,
    assessment_completed: false,
  }
  const onSaveDraft = (draft) => {
    const savedDraft = saveMockAssessmentDraft(project.id, draft)
    setAssessment((current) => ({ ...current, draft: savedDraft }))
  }
  const onCompleteProject = (answers) => {
    const completed = completeMockAssessment(project.id, answers)
    setAssessment(completed)
    navigate(roadmapPath, { replace: true })
  }
  if (summary) {
    const canReview = ASSESSMENT_QUESTIONS.every((_, index) => !validateAssessmentStep(projectWithDraft.draft.answers, index + 1))
    if (!canReview) return <Navigate to={assessmentPath} replace />
    return <AssessmentResult
      project={projectWithDraft}
      result={null}
      onSaveDraft={onSaveDraft}
      onCompleteProject={onCompleteProject}
      roadmapPath={roadmapPath}
      assessmentPath={assessmentPath}
    />
  }
  return <AssessmentWizard project={projectWithDraft} onSaveDraft={onSaveDraft} resultPath={resultPath} />
}

function MentorRoute() {
  const { user } = useAuth()
  if (user.role !== 'mentor') return <Navigate to="/dashboard" replace />
  return <Navigate to="/onboarding/mentor" replace />
}

function RoleOnboardingRoute() {
  const { user } = useAuth()
  const { role } = useParams()
  if (!['investor', 'mentor'].includes(role) || user.role !== role) {
    return <Navigate to="/dashboard" replace />
  }
  return <RoleOnboarding key={user.id} />
}

export default function AppRouter() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])

  return (
    <Suspense fallback={<div className="route-fallback" role="status" aria-label="Loading LabX"><div className="spinner" /></div>}>
      <Routes>
        <Route path="/" element={<EntryRoute />} />
        <Route path="/intro" element={<IntroVideo />} />
        <Route path="/register" element={<Register />} />
        <Route path="/login" element={<Login />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route element={<ProtectedLayout />}>
          <Route path="/onboarding/:role" element={<RoleOnboardingRoute />} />
          <Route path="/assessment" element={<LegacyAssessmentRoute />} />
          <Route path="/assessment/result" element={<LegacyAssessmentRoute result />} />
          <Route path="/roadmap/:projectId/assessment" element={<ProjectRoute view="assessment" />} />
          <Route path="/roadmap/:projectId/result" element={<ProjectRoute view="result" />} />
          <Route path="/roadmap/demo/:projectId/assessment" element={<FounderOnly><MockAssessmentRoute /></FounderOnly>} />
          <Route path="/roadmap/demo/:projectId/result" element={<FounderOnly><MockAssessmentRoute summary /></FounderOnly>} />
          <Route path="/mentor/assessment" element={<MentorRoute />} />
        </Route>
        <Route element={<ProtectedAppLayout />}>
          <Route path="/q1" element={<Navigate to="/dashboard" replace />} />
          <Route path="/roadmap" element={<FounderOnly><ProjectsPage /></FounderOnly>} />
          <Route path="/roadmap/new" element={<FounderOnly><NewProjectPage /></FounderOnly>} />
          <Route path="/join-roadmap" element={<FounderOnly><LegacyJoinRoadmapRoute /></FounderOnly>} />
          <Route path="/roadmap/join" element={<FounderOnly><LegacyJoinRoadmapRoute /></FounderOnly>} />
          <Route path="/roadmap/joined/:ownerId/:projectId" element={<JoinedRoadmapRoute />} />
          <Route path="/roadmap/demo/:projectId" element={<FounderOnly><MockRoadmapRoute /></FounderOnly>} />
          <Route path="/roadmap/:projectId" element={<ProjectRoute view="roadmap" />} />
          <Route path="/dashboard" element={<OnboardingComplete />} />
          <Route path="/chats" element={<ChatsPage />} />
          <Route path="/companion" element={<LegacyCompanionRoute />} />
          <Route path="/achievements" element={<AchievementsPage />} />
          <Route path="/events" element={<EventsPage />} />
          <Route path="/profile/:userId" element={<ProfilePage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/notifications" element={<Navigate to="/dashboard?notifications=1" replace />} />
          <Route path="/leaderboard" element={<FounderOnly><LeaderboardPage /></FounderOnly>} />
          <Route path="/guild" element={<FounderFeature />} />
          <Route path="/social" element={<FounderOnly><SocialPreview /></FounderOnly>} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
