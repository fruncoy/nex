import React from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet } from 'react-router-dom'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { ToastProvider } from './contexts/ToastContext'
import { Layout } from './components/Layout'
import { LoginForm } from './components/auth/LoginForm'
import { NicheCandidates } from './pages/NicheCandidates'
import { NicheInterviews } from './pages/NicheInterviews'
import { Updates } from './pages/Updates'
import { Niche } from './pages/Niche'
import { NicheCourses } from './pages/NicheCourses'
import { NicheTraining } from './pages/NicheTraining'
import { NicheFees } from './pages/NicheFees'
import { NicheTimetable } from './pages/NicheTimetable'
import { NicheReports } from './pages/NicheReports'
import { NicheGrading } from './pages/NicheGrading'
import { Blacklisted } from './pages/Blacklisted'
import { SMSManagement } from './pages/SMSManagement'
import { BadDebt } from './pages/BadDebt'
import { NestaraAI } from './pages/NestaraAI'
import { CreateProfile } from './pages/CreateProfile'

import { GetMatch } from './pages/GetMatch'
import NicheProgressTracking from './pages/NicheProgressTracking'
import { Digest } from './pages/Digest'
import VerifyCertificate from './pages/VerifyCertificate'

import { StaffManagement } from './pages/StaffManagement'
import { MemberPortal } from './pages/MemberPortal'
import { MemberAdmin } from './pages/MemberAdmin'
import { XtrasDashboard } from './pages/XtrasDashboard'
import { XtrasDispatchBoard } from './pages/XtrasDispatchBoard'
import { XtrasPackages } from './pages/XtrasPackages'
import { XtrasRateCards } from './pages/XtrasRateCards'
import { Xtras } from './pages/Xtras'

function ProtectedLayout() {
  const { user, loading } = useAuth()

  console.log('ProtectedLayout - user:', user, 'loading:', loading)

  if (loading) {
    console.log('ProtectedLayout - showing loading spinner')
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-nestalk-primary"></div>
      </div>
    )
  }

  if (!user) {
    console.log('ProtectedLayout - no user, showing login')
    return <LoginForm />
  }

  console.log('ProtectedLayout - user authenticated, showing layout with outlet')
  return <Layout />
}

function ProtectedDigest() {
  const { user, loading } = useAuth()
  if (loading) return (
    <div className="min-h-screen bg-white flex items-center justify-center">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#AE491E]"></div>
    </div>
  )
  if (!user) return <LoginForm />
  return <Digest />
}

function MemberSubdomainRedirect() {
  const isMemberDomain = window.location.hostname === 'member.nestara.co.ke'

  if (isMemberDomain) {
    return <MemberPortal />
  }

  return <Outlet />
}

function AppRoutes() {
  console.log('AppRoutes rendering')
  return (
    <Routes>
      {/* Public certificate verification — must be outside MemberSubdomainRedirect
          so it works on member.nestara.co.ke without hitting the member portal */}
      <Route path="/verify/:token" element={<VerifyCertificate />} />

      <Route element={<MemberSubdomainRedirect />}>
        <Route path="/createprofile" element={<CreateProfile />} />
        <Route path="/" element={<ProtectedLayout />}>
          <Route index element={<Niche />} />
          <Route path="niche-candidates" element={<NicheCandidates />} />
          <Route path="niche-interviews" element={<NicheInterviews />} />
          <Route path="niche" element={<Niche />} />
          <Route path="niche-courses" element={<NicheCourses />} />
          <Route path="niche-reports" element={<NicheReports />} />
          <Route path="niche-training" element={<NicheTraining />} />
          <Route path="niche-fees" element={<NicheFees />} />
          <Route path="bad-debt" element={<BadDebt />} />
          <Route path="niche-timetable" element={<NicheTimetable />} />
          <Route path="niche-grading" element={<NicheGrading />} />
          <Route path="niche-progress" element={<NicheProgressTracking />} />
          <Route path="get-match" element={<GetMatch />} />

          <Route path="sms" element={<SMSManagement />} />
          <Route path="nestara-ai" element={<NestaraAI />} />
          <Route path="staff-management" element={<StaffManagement />} />
          <Route path="member-admin" element={<MemberAdmin />} />
          <Route path="updates" element={<Updates />} />

          <Route path="xtras" element={<Xtras />} />
        </Route>
        <Route path="/digest" element={<ProtectedDigest />} />
        <Route path="/member" element={<MemberPortal />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

function App() {
  return (
    <AuthProvider>
      <Router>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </Router>
    </AuthProvider>
  )
}

export default App