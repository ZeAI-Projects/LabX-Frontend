import { Navigate, useLocation } from 'react-router-dom';
import { legacyJoinRoadmapUrl } from '../services/join_roadmap_navigation.js';

// Compatibility for earlier entry points; discovery now lives in Roadmap tabs.
export function JoinRoadmapPopup() {
  const { search } = useLocation();
  return <Navigate to={legacyJoinRoadmapUrl(search)} replace />;
}
