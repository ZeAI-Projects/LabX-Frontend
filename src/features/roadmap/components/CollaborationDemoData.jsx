import { useState } from 'react';
import { useAuth } from '../../../hooks/use_auth.js';
import { demoDataKey, DEMO_DATA_PASSWORD, loadCollaborationDemo } from '../services/collaboration_demo.js';

export function CollaborationDemoData() {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(() => {
    try { return JSON.parse(localStorage.getItem(demoDataKey(user.id))); } catch { return null; }
  });
  async function load() {
    setBusy(true); setError('');
    try { setLoaded(await loadCollaborationDemo()); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <details className="collaboration-demo-data" style={{ margin: '12px 0', padding: '12px', border: '1px solid #334155', borderRadius: 12 }}>
    <summary>Try collaboration with demo data</summary>
    <p>Add realistic sample roadmaps and requests to this browser. Your existing work stays intact.</p>
    {!loaded && <button className="rm-button" disabled={busy} onClick={load}>{busy ? 'Loading demo data...' : 'Load demo data'}</button>}
    {error && <p role="alert">{error}</p>}
    {loaded && <div><p role="status">Demo data loaded. Open Joined as Member for CareBridge, Browse Opportunities to join a mission, Invitations to review requests, and Sent Requests for pending, approved, and declined examples.</p>
      <p>Your Community Care - Demo roadmap has incoming requests. SkillNest has a direct team invitation waiting for you.</p>
      <p>To review the other side, sign out and sign in with one of these demo accounts. Password: <code>{DEMO_DATA_PASSWORD}</code></p>
      <ul>{loaded.accounts.map(account => <li key={account.email}>{account.name}: <code>{account.email}</code></li>)}</ul>
    </div>}
  </details>;
}
