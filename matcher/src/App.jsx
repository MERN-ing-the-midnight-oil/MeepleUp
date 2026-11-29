import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth.jsx";
import { HomeScreen } from "./screens/HomeScreen.jsx";
import { NowScreen } from "./screens/NowScreen.jsx";
import { QuizScreen } from "./screens/QuizScreen.jsx";
import { ScanScreen } from "./screens/ScanScreen.jsx";
import { TableScreen } from "./screens/TableScreen.jsx";
import { VenueEntryScreen } from "./screens/VenueEntryScreen.jsx";
import { VenueScreen } from "./screens/VenueScreen.jsx";

export default function App() {
  const { ready, error } = useAuth();

  if (!ready) {
    return (
      <div className="boot">
        <p>Loading Meeple Matcher…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="boot boot--error">
        <h1>Meeple Matcher</h1>
        <p>{error}</p>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <Routes>
        <Route path="/" element={<HomeScreen />} />
        <Route path="/now" element={<NowScreen />} />
        <Route path="/quiz" element={<QuizScreen />} />
        <Route path="/scan" element={<ScanScreen />} />
        <Route path="/venue" element={<VenueScreen />} />
        <Route path="/v/:venueId" element={<VenueEntryScreen />} />
        <Route path="/t/:tableId" element={<TableScreen />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}
