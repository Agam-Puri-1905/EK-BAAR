import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Welcome from './pages/Welcome';
import Auth from './pages/Auth';
import NewCase from './pages/NewCase';
import Upload from './pages/Upload';
import Review from './pages/Review';
import AssetMap from './pages/AssetMap';
import EnterOnce from './pages/EnterOnce';
import AssetDetail from './pages/AssetDetail';
import ClaimPack from './pages/ClaimPack';
import Tracker from './pages/Tracker';
import LegalHelp from './pages/LegalHelp';
import Escalation from './pages/Escalation';
import FindWhatMissing from './pages/FindWhatMissing';
import RequireAuth from './components/RequireAuth';


export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Welcome />} />
        <Route path="/auth" element={<Auth />} />
        <Route path="/case/new" element={<RequireAuth><NewCase /></RequireAuth>} />
        <Route path="/case/:id/upload" element={<RequireAuth><Upload /></RequireAuth>} />
        <Route path="/case/:id/review" element={<RequireAuth><Review /></RequireAuth>} />
        <Route path="/case/:id/map" element={<RequireAuth><AssetMap /></RequireAuth>} />
        <Route path="/case/:id/enter-once" element={<RequireAuth><EnterOnce /></RequireAuth>} />
        <Route path="/case/:id/asset/:assetId" element={<RequireAuth><AssetDetail /></RequireAuth>} />
        <Route path="/case/:id/asset/:assetId/pack" element={<RequireAuth><ClaimPack /></RequireAuth>} />
        <Route path="/case/:id/tracker" element={<RequireAuth><Tracker /></RequireAuth>} />
        <Route path="/case/:id/legal-help" element={<RequireAuth><LegalHelp /></RequireAuth>} />
        <Route path="/case/:id/escalation" element={<RequireAuth><Escalation /></RequireAuth>} />
        <Route path="/case/:id/find-missing" element={<RequireAuth><FindWhatMissing /></RequireAuth>} />
      </Routes>
    </BrowserRouter>
  );
}
