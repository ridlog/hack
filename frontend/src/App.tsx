import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

import LoginView from "./components/LoginView";
import RecordView from "./components/RecordView";
import ReviewView from "./components/ReviewView";
import { authMe, fetchSession } from "./lib/api";
import type { SessionT } from "./lib/api";

type View =
  | { name: "record" }
  | { name: "processing" }
  | { name: "review"; session: SessionT };

const STEPS = ["上传音频 · 词级时间戳转写", "检测填充词、停顿与句式", "整理卡壳时间轴与规则点评"];

function ProcessingSteps() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 1600);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="steps">
      {STEPS.map((label, i) => (
        <div key={label} className={`step ${i <= step ? "done" : ""}`}>
          <motion.span
            className="step-dot"
            animate={i <= step ? { scale: [0.6, 1.15, 1], backgroundColor: "var(--amber)" } : {}}
            transition={{ duration: 0.4 }}
          />
          {label}
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const [view, setView] = useState<View>({ name: "record" });
  const [question, setQuestion] = useState("Please introduce yourself briefly.");
  // 全局认证闸门：未认证时整个应用只渲染登录页，杜绝任何绕过入口
  const [auth, setAuth] = useState<"checking" | "ok" | "required">("checking");

  useEffect(() => {
    authMe()
      .then((state) => {
        if (state.beta_required && !state.authed) {
          setAuth("required");
          return;
        }
        setAuth("ok");
        const id = new URLSearchParams(window.location.search).get("s");
        if (!id) return;
        fetchSession(id)
          .then((session) => setView({ name: "review", session }))
          .catch(() => setView({ name: "record" }));
      })
      .catch(() => setAuth("required")); // 预检失败安全兜底到登录页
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
        {auth === "ok" && view.name !== "record" && (
          <button className="btn btn-ghost" onClick={goRecord}>
            新练习
          </button>
        )}
      </header>

      <main className="main">
        <AnimatePresence mode="wait">
          <motion.div
            key={view.name + (view.name === "review" ? view.session.id : "")}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
          >
            {auth === "checking" && (
              <div className="processing">
                <div className="spinner" />
              </div>
            )}
            {auth === "required" && <LoginView />}
            {auth === "ok" && view.name === "record" && (
              <RecordView
                initialQuestion={question}
                onQuestionChange={setQuestion}
                onProcessing={() => setView({ name: "processing" })}
                onReady={onReady}
              />
            )}
            {auth === "ok" && view.name === "processing" && (
              <div className="processing">
                <div className="spinner" />
                <p>正在转写与分析…</p>
                <ProcessingSteps />
                <p className="muted small">转写完成后立即展示内容，深度点评稍后自动补上</p>
              </div>
            )}
            {auth === "ok" && view.name === "review" && (
              <ReviewView session={view.session} onRetake={onRetake} />
            )}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}
