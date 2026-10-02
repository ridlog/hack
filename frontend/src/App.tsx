import { useEffect, useState } from "react";

import LoginView from "./components/LoginView";
import RecordView from "./components/RecordView";
import ReviewView from "./components/ReviewView";
import { authMe, fetchSession } from "./lib/api";
import type { SessionT } from "./lib/api";

type View =
  | { name: "record" }
  | { name: "processing" }
  | { name: "login" }
  | { name: "review"; session: SessionT };

export default function App() {
  const [view, setView] = useState<View>({ name: "record" });
  const [question, setQuestion] = useState("Please introduce yourself briefly.");

  useEffect(() => {
    authMe()
      .then((state) => {
        if (state.beta_required && !state.authed) setView({ name: "login" });
      })
      .catch(() => {});
    const id = new URLSearchParams(window.location.search).get("s");
    if (!id) return;
    fetchSession(id)
      .then((session) => setView({ name: "review", session }))
      .catch(() => setView({ name: "record" }));
  }, []);

  const goRecord = () => {
    window.history.replaceState(null, "", window.location.pathname);
    setView({ name: "record" });
  };

  const onReady = (session: SessionT) => {
    window.history.replaceState(null, "", `?s=${session.id}`);
    setView({ name: "review", session });
  };

  const onRetake = (q: string) => {
    setQuestion(q);
    window.history.replaceState(null, "", window.location.pathname);
    setView({ name: "record" });
  };

  return (
    <div className="app">
      <header className="navbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden>
            <i />
            <i />
            <i />
          </span>
          <span className="brand-name">elo</span>
          <span className="brand-sub">面试表达教练</span>
        </div>
        {view.name !== "record" && (
          <button className="btn btn-ghost" onClick={goRecord}>
            新练习
          </button>
        )}
      </header>

      <main className="main">
        {view.name === "login" && <LoginView />}
        {view.name === "record" && (
          <RecordView
            initialQuestion={question}
            onQuestionChange={setQuestion}
            onProcessing={() => setView({ name: "processing" })}
            onReady={onReady}
          />
        )}
        {view.name === "processing" && (
          <div className="processing">
            <div className="spinner" />
            <p>正在转写与分析…</p>
            <p className="muted">本地语音识别运行中，首次使用需下载识别模型</p>
          </div>
        )}
        {view.name === "review" && <ReviewView session={view.session} onRetake={onRetake} />}
      </main>
    </div>
  );
}
