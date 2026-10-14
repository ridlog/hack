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
      setError(err instanceof Error ? err.message : "登录失败");
      setBusy(false);
    }
  };

  return (
    <div className="record login-page">
      <section className="login-intro">
        <p className="eyebrow">YOUR ENGLISH SPEAKING STUDIO</p>
        <h1>Find your voice.<br /><em>One practice at a time.</em></h1>
        <p>录下英文，听见细节。让下一次开口，多一点自信。</p>
      </section>
      <form className="record-card login-card" onSubmit={submit}>
        <h2>elo 内测中</h2>
        <p className="muted">凭邀请进入。</p>
        <label className="field-label" htmlFor="login-username">账号</label>
        <input
          className="question-input"
          id="login-username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          autoFocus
        />
        <label className="field-label" htmlFor="login-password">密码</label>
        <input
          className="question-input"
          id="login-password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />
        <button className="login-btn" type="submit" disabled={busy || !username || !password}>
          {busy ? "验证中…" : "进入练习"}
        </button>
        {error && <div className="error">{error}</div>}
      </form>
    </div>
  );
}
