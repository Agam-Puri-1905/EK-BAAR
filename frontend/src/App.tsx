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
import Profile from './pages/Profile';


export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Welcome />} />
        <Route path="/auth" element={<Auth />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/case/new" element={<NewCase />} />
        <Route path="/case/:id/upload" element={<Upload />} />
        <Route path="/case/:id/review" element={<Review />} />
        <Route path="/case/:id/map" element={<AssetMap />} />
        <Route path="/case/:id/enter-once" element={<EnterOnce />} />
        <Route path="/case/:id/asset/:assetId" element={<AssetDetail />} />
        <Route path="/case/:id/asset/:assetId/pack" element={<ClaimPack />} />
        <Route path="/case/:id/tracker" element={<Tracker />} />
        <Route path="/case/:id/legal-help" element={<LegalHelp />} />
        <Route path="/case/:id/escalation" element={<Escalation />} />
        <Route path="/case/:id/find-missing" element={<FindWhatMissing />} />
      </Routes>
    </BrowserRouter>
  );
}
