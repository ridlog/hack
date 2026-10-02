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
    <div className="record">
      <form className="record-card login-card" onSubmit={submit}>
        <h1>elo 内测中</h1>
        <p className="muted">当前为邀请制内测，请输入内测账号继续。</p>
        <label className="field-label">账号</label>
        <input
          className="question-input"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          autoFocus
        />
        <label className="field-label">密码</label>
        <input
          className="question-input"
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
