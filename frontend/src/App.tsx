import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Routes, Route } from 'react-router-dom';
import Landing from './pages/Landing';
import Welcome from './pages/Welcome';
import Auth from './pages/Auth';
import Profile from './pages/Profile';
import RequireAuth from './components/RequireAuth';
import { AuthProvider } from './context/AuthContext';

const NewCase = lazy(() => import('./pages/NewCase'));
const Upload = lazy(() => import('./pages/Upload'));
const Review = lazy(() => import('./pages/Review'));
const AssetMap = lazy(() => import('./pages/AssetMap'));
const EnterOnce = lazy(() => import('./pages/EnterOnce'));
const AssetDetail = lazy(() => import('./pages/AssetDetail'));
const ClaimPack = lazy(() => import('./pages/ClaimPack'));
const Tracker = lazy(() => import('./pages/Tracker'));
const LegalHelp = lazy(() => import('./pages/LegalHelp'));
const Escalation = lazy(() => import('./pages/Escalation'));
const FindWhatMissing = lazy(() => import('./pages/FindWhatMissing'));

export function AppRoutes() {
  return (
    // Case screens load on demand so the public landing page stays light on phones.
    <Suspense fallback={<div className="min-h-screen bg-bg" aria-busy="true" />}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/start" element={<Welcome />} />
        <Route path="/auth" element={<Auth />} />
        <Route
          path="/profile"
          element={
            <RequireAuth>
              <Profile />
            </RequireAuth>
          }
        />
        <Route
          path="/case/new"
          element={
            <RequireAuth>
              <NewCase />
            </RequireAuth>
          }
        />
        <Route
          path="/case/:id/upload"
          element={
            <RequireAuth>
              <Upload />
            </RequireAuth>
          }
        />
        <Route
          path="/case/:id/review"
          element={
            <RequireAuth>
              <Review />
            </RequireAuth>
          }
        />
        <Route
          path="/case/:id/map"
          element={
            <RequireAuth>
              <AssetMap />
            </RequireAuth>
          }
        />
        <Route
          path="/case/:id/enter-once"
          element={
            <RequireAuth>
              <EnterOnce />
            </RequireAuth>
          }
        />
        <Route
          path="/case/:id/asset/:assetId"
          element={
            <RequireAuth>
              <AssetDetail />
            </RequireAuth>
          }
        />
        <Route
          path="/case/:id/asset/:assetId/pack"
          element={
            <RequireAuth>
              <ClaimPack />
            </RequireAuth>
          }
        />
        <Route
          path="/case/:id/tracker"
          element={
            <RequireAuth>
              <Tracker />
            </RequireAuth>
          }
        />
        <Route
          path="/case/:id/legal-help"
          element={
            <RequireAuth>
              <LegalHelp />
            </RequireAuth>
          }
        />
        <Route
          path="/case/:id/escalation"
          element={
            <RequireAuth>
              <Escalation />
            </RequireAuth>
          }
        />
        <Route
          path="/case/:id/find-missing"
          element={
            <RequireAuth>
              <FindWhatMissing />
            </RequireAuth>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
