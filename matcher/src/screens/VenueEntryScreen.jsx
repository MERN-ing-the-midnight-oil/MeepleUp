import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { getVenue, venueLoadError } from "../services/venues.js";

export function VenueEntryScreen() {
  const { venueId } = useParams();
  const navigate = useNavigate();
  const { ensureSession } = useAuth();
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await ensureSession();
        const venue = await getVenue(venueId);
        if (cancelled) return;
        if (!venue) {
          setMissing(true);
          return;
        }
        navigate(`/scan?venue=${encodeURIComponent(venue.id)}`, { replace: true });
      } catch (err) {
        console.error(err);
        if (!cancelled) setError(venueLoadError(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [venueId, ensureSession, navigate]);

  if (missing) {
    return (
      <div className="screen">
        <p className="status-line is-error">Ask the cafe for a new flyer.</p>
        <Link to="/" className="btn btn--primary">Home</Link>
      </div>
    );
  }

  if (error) {
    return (
      <div className="screen">
        <p className="status-line is-error">{error}</p>
        <Link to="/" className="btn btn--primary">Home</Link>
      </div>
    );
  }

  return (
    <div className="boot">
      <p>Opening the cafe’s games…</p>
    </div>
  );
}
