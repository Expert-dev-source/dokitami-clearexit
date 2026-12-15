import { useState, type FormEvent } from 'react';
import { getSupabase, supabaseConfigured } from '../supabaseClient';

interface Props {
  userEmail: string;
  syncState: string;
}

export default function AuthPanel({ userEmail, syncState }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const supabase = await getSupabase();
    if (!supabase) return;
    setBusy(true);
    setMessage('');
    const result =
      mode === 'signin'
        ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
        : await supabase.auth.signUp({ email: email.trim(), password });
    setBusy(false);
    if (result.error) {
      setMessage(result.error.message);
    } else if (mode === 'signup' && !result.data.session) {
      setMessage('Account created. Check your email to confirm, then sign in.');
    } else {
      setMessage('Signed in. Your private cloud workspace is loading.');
      setPassword('');
    }
  }

  async function signOut() {
    const supabase = await getSupabase();
    if (!supabase) return;
    await supabase.auth.signOut();
    setMessage('Signed out. Demo workspace is active on this device.');
  }

  return (
    <section className="panel auth-panel" aria-label="Cloud workspace">
      <div className="panel-head">
        <div>
          <p className="eyebrow">Secure backend</p>
          <h2>{userEmail ? 'Cloud workspace' : 'Secure cloud workspace'}</h2>
        </div>
        <span className={`sync-badge ${userEmail ? 'cloud' : ''}`}>{syncState}</span>
      </div>

      {!supabaseConfigured ? (
        <p className="muted">
          Demo workspace is active. Add Supabase environment variables and run the included migration to enable Auth,
          Row Level Security and cloud sync.
        </p>
      ) : userEmail ? (
        <>
          <p className="muted">Signed in as <strong>{userEmail}</strong>. Row Level Security keeps this workspace private.</p>
          <button type="button" className="ghost-button full" onClick={signOut}>Sign out</button>
        </>
      ) : (
        <form onSubmit={submit} className="auth-form">
          <label>
            Work email
            <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" />
          </label>
          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={8}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            />
          </label>
          <button className="primary-button full" type="submit" disabled={busy}>
            {busy ? 'Please wait' : mode === 'signin' ? 'Sign in to cloud' : 'Create HR account'}
          </button>
          <button
            type="button"
            className="text-button"
            onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}
          >
            {mode === 'signin' ? 'New HR user? Create account' : 'Already have an account? Sign in'}
          </button>
        </form>
      )}
      <ul className="backend-proof">
        <li>Supabase Auth private workspace</li>
        <li>Row Level Security on employees and audit</li>
        <li>Append-only audit events</li>
        <li>Closed records locked by database trigger</li>
      </ul>
      {message && <p className="success-note" role="status">{message}</p>}
    </section>
  );
}
