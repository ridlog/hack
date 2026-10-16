import { useState } from "react";

import { login } from "../lib/api";

export default function LoginView() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(username.trim(), password);
      window.location.reload(); // 登录态由 Cookie 承载，整页刷新走正常入口
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
      setBusy(false);
    }
  };

  return (
    <div className="record login-page">
      <section className="login-intro">
        <p className="eyebrow">YOUR ENGLISH SPEAKING STUDIO</p>
        <h1>Find your voice.<br /><em>One practice at a time.</em></h1>
        <p>Record, review, and speak with more confidence.</p>
      </section>
      <form className="record-card login-card" onSubmit={submit}>
        <h2>elo private beta</h2>
        <p className="muted">Sign in with your invitation.</p>
        <label className="field-label" htmlFor="login-username">Username</label>
        <input
          className="question-input"
          id="login-username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          autoFocus
        />
        <label className="field-label" htmlFor="login-password">Password</label>
        <input
          className="question-input"
          id="login-password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />
        <button className="login-btn" type="submit" disabled={busy || !username || !password}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
        {error && <div className="error">{error}</div>}
      </form>
    </div>
  );
}
