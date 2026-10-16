import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";

import LoginView from "./components/LoginView";
import RecordView from "./components/RecordView";
import ReviewView from "./components/ReviewView";
import HistoryView from "./components/HistoryView";
import { authMe, fetchSession } from "./lib/api";
import type { SessionT } from "./lib/api";

type View =
  | { name: "record" }
  | { name: "processing" }
  | { name: "history" }
  | { name: "review"; session: SessionT };

const STEPS = ["Transcribing", "Finding hesitations", "Preparing feedback"];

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
          <motion.span className="step-dot" animate={i <= step ? { scale: [0.6, 1.15, 1], backgroundColor: "var(--amber)" } : {}} transition={{ duration: 0.4 }} />
          {label}
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const [view, setView] = useState<View>({ name: "record" });
  const [question, setQuestion] = useState("Tell us about your best project this semester.");
  const [auth, setAuth] = useState<"checking" | "ok" | "required">("checking");
  const [captureActive, setCaptureActive] = useState(false);
  const [loadingReview, setLoadingReview] = useState(false);
  const [error, setError] = useState("");
  const requestRef = useRef<AbortController | null>(null);
  const navigationRef = useRef(0);

  const cancelLoad = useCallback(() => {
    navigationRef.current++;
    requestRef.current?.abort();
    requestRef.current = null;
    setLoadingReview(false);
    setError("");
  }, []);

  const openSession = useCallback(async (id: string, push = true) => {
    navigationRef.current++;
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoadingReview(true);
    setError("");
    try {
      const session = await fetchSession(id, controller.signal);
      if (controller.signal.aborted) return;
      if (push) window.history.pushState(null, "", `?s=${encodeURIComponent(session.id)}`);
      setView({ name: "review", session });
    } catch {
      if (!controller.signal.aborted) setError("Unable to open this practice. Try again or choose another session.");
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setLoadingReview(false);
      }
    }
  }, []);

  const readRoute = useCallback(() => {
    cancelLoad();
    setCaptureActive(false);
    const params = new URLSearchParams(window.location.search);
    const id = params.get("s");
    if (id) {
      void openSession(id, false);
    } else {
      setView(params.get("view") === "history" ? { name: "history" } : { name: "record" });
    }
  }, [cancelLoad, openSession]);

  useEffect(() => {
    let active = true;
    authMe().then((state) => {
      if (!active) return;
      if (state.beta_required && !state.authed) { setAuth("required"); return; }
      setAuth("ok");
      readRoute();
    }).catch(() => { if (active) setAuth("required"); });
    return () => { active = false; requestRef.current?.abort(); };
  }, [readRoute]);

  useEffect(() => {
    if (auth !== "ok") return;
    window.addEventListener("popstate", readRoute);
    return () => window.removeEventListener("popstate", readRoute);
  }, [auth, readRoute]);

  const goRecord = () => {
    cancelLoad();
    window.history.pushState(null, "", window.location.pathname);
    setView({ name: "record" });
  };
  const goHistory = () => {
    cancelLoad();
    window.history.pushState(null, "", "?view=history");
    setView({ name: "history" });
  };
  const onReady = (session: SessionT) => {
    cancelLoad();
    setCaptureActive(false);
    window.history.pushState(null, "", `?s=${encodeURIComponent(session.id)}`);
    setView({ name: "review", session });
  };
  const onRetake = (q: string) => { setQuestion(q); goRecord(); };
  // 回调保留发起页面的版本，后来的提交不能替旧请求认领界面。
  const renderNavigation = navigationRef.current;

  return (
    <MotionConfig reducedMotion="user">
      <div className="app">
        <header className="navbar">
          <div className="brand">
            <img src="/logo.svg" alt="" className="brand-logo" />
            <span className="brand-name">elo</span>
            <span className="brand-sub">English speaking coach</span>
          </div>
          {auth === "ok" && (
            <nav className="nav-actions" aria-label="Main navigation">
              <button className={`btn btn-ghost nav-history ${view.name === "history" ? "active" : ""}`} disabled={captureActive || view.name === "processing"} aria-current={view.name === "history" ? "page" : undefined} onClick={goHistory}>Practice history</button>
              {view.name !== "record" && <button className="btn btn-ghost" disabled={view.name === "processing"} onClick={goRecord}>New practice</button>}
            </nav>
          )}
        </header>
        <main className="main">
          {error && <div className="error app-notice" role="alert">{error}<button className="btn btn-ghost" onClick={() => setError("")}>Dismiss</button></div>}
          {loadingReview && <div className="app-loading" role="status"><span className="spinner-inline" aria-hidden />Opening review…</div>}
          <AnimatePresence mode="wait">
            <motion.div key={view.name + (view.name === "review" ? view.session.id : "")} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.22, ease: "easeOut" }}>
              {auth === "checking" && <div className="processing"><div className="spinner" /></div>}
              {auth === "required" && <LoginView />}
              {auth === "ok" && view.name === "record" && <RecordView initialQuestion={question} onQuestionChange={setQuestion} onCaptureChange={setCaptureActive} onProcessing={() => { if (renderNavigation !== navigationRef.current) return; setView({ name: "processing" }); }} onReady={(session) => { if (renderNavigation === navigationRef.current) onReady(session); }} onError={(message) => { if (renderNavigation !== navigationRef.current) return; setCaptureActive(false); setError(message); setView({ name: "record" }); }} />}
              {auth === "ok" && view.name === "processing" && <div className="processing"><div className="spinner" /><p>Analyzing…</p><ProcessingSteps /></div>}
              {auth === "ok" && view.name === "review" && <ReviewView session={view.session} onRetake={onRetake} />}
              {auth === "ok" && view.name === "history" && <HistoryView onOpenSession={(id) => { void openSession(id); }} onNewPractice={goRecord} />}
            </motion.div>
          </AnimatePresence>
        </main>
        <footer className="site-footer"><span>elo · Speak with confidence</span><span>Practice makes confidence.</span></footer>
      </div>
    </MotionConfig>
  );
}
