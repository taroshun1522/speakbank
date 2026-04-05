"use client";

import {
  useState, useEffect, useRef, useCallback, useMemo,
} from "react";
import {
  loadData, saveData, speak,
  extractWords, generateQuestions, getQuestionFeedback,
  DEFAULT_THEMES,
  type Sentence, type Word, type Question, type FeedbackResult, type AppData,
} from "@/app/lib/speakbank";

// ─── Styles (module-scope, never re-created) ───────────────────────
const S = {
  app: { minHeight: "100dvh", background: "#0a0a12", color: "#e0e0ec", fontFamily: "'Hiragino Sans','DM Sans',sans-serif", display: "flex", flexDirection: "column" as const },
  header: { padding: "16px 22px", display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #16162a", flexShrink: 0 },
  logo: { fontSize: 19, fontWeight: 800, fontFamily: "monospace", letterSpacing: "-0.04em", color: "#f0f0f8" },
  accent: { color: "#f59e0b" },
  nav: { display: "flex", gap: 2 },
  nb: (a: boolean) => ({ background: a ? "#16162a" : "transparent", color: a ? "#f0f0f8" : "#555", border: "none", borderRadius: 8, padding: "7px 13px", cursor: "pointer", fontSize: 12, fontWeight: a ? 600 : 400, transition: "all 0.15s" } as React.CSSProperties),
  main: { flex: 1, padding: "20px 22px", maxWidth: 680, margin: "0 auto", width: "100%", boxSizing: "border-box" as const, overflowY: "auto" as const },
  secTitle: { fontSize: 10, fontWeight: 700, color: "#444", textTransform: "uppercase" as const, letterSpacing: "0.12em", marginBottom: 12, fontFamily: "monospace" },
  chip: (a: boolean) => ({ background: a ? "#f59e0b" : "#14142a", color: a ? "#0a0a12" : "#888", border: `1px solid ${a ? "#f59e0b" : "#22223a"}`, borderRadius: 20, padding: "5px 13px", cursor: "pointer", fontSize: 12, fontWeight: a ? 700 : 400, transition: "all 0.15s", whiteSpace: "nowrap" as const } as React.CSSProperties),
  card: { background: "#0e0e1e", border: "1px solid #1a1a2e", borderRadius: 14, padding: "16px 18px", marginBottom: 10 },
  input: { width: "100%", background: "#0e0e1e", border: "1px solid #22223a", borderRadius: 10, color: "#e0e0ec", fontSize: 15, padding: "12px 14px", outline: "none", fontFamily: "inherit", boxSizing: "border-box" as const, resize: "vertical" as const, lineHeight: 1.7 },
  select: { width: "100%", background: "#0e0e1e", border: "1px solid #22223a", borderRadius: 10, color: "#e0e0ec", fontSize: 15, padding: "12px 14px", outline: "none", fontFamily: "inherit", cursor: "pointer" },
  btn: (v?: string) => ({ background: v === "primary" ? "#f59e0b" : v === "green" ? "#22c55e" : v === "ghost" ? "transparent" : "#16162a", color: v === "primary" ? "#0a0a12" : v === "green" ? "#0a0a12" : "#ddd", border: v === "ghost" ? "1px solid #2a2a3e" : "none", borderRadius: 10, padding: "11px 20px", cursor: "pointer", fontSize: 14, fontWeight: 700, transition: "all 0.15s" } as React.CSSProperties),
  micBtn: (rec: boolean) => ({ width: 80, height: 80, borderRadius: "50%", background: rec ? "#ef4444" : "#22c55e", border: "none", cursor: "pointer", fontSize: 32, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: rec ? "0 0 0 10px rgba(239,68,68,0.18),0 0 0 22px rgba(239,68,68,0.07)" : "0 0 0 10px rgba(34,197,94,0.14)", transition: "all 0.2s" } as React.CSSProperties),
  err: { color: "#f87171", fontSize: 13, padding: "10px 14px", background: "#1f0d0d", borderRadius: 8, border: "1px solid #3a1515", marginTop: 8 },
  label: { fontSize: 12, color: "#666", marginBottom: 6, display: "block", fontFamily: "monospace" },
  empty: { textAlign: "center" as const, padding: "60px 0", color: "#333" },
  wordPill: { display: "inline-block", background: "#14142a", border: "1px solid #22223a", borderRadius: 6, padding: "3px 10px", fontSize: 12, color: "#888", margin: "3px 3px 0 0" },
};

const Q_TYPE_STYLE: Record<string, { bg: string; border: string; text: string }> = {
  "情報説明":   { bg: "#0f1a2e", border: "#1a3060", text: "#60a5fa" },
  "意見を言う": { bg: "#1a0f2e", border: "#2a1a60", text: "#a78bfa" },
  "ロールプレイ": { bg: "#0f1f10", border: "#1a3a1a", text: "#22c55e" },
};

// ─── useSpeechRecognition ──────────────────────────────────────────
function useSpeechRecognition() {
  const [recording, setRecording] = useState(false);
  const [transcript, setTranscript] = useState("");
  const recRef = useRef<SpeechRecognition | null>(null);
  const partsRef = useRef<string[]>([]);
  const stoppingRef = useRef(false);

  const start = useCallback((onError?: (msg: string) => void) => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { onError?.("Chrome推奨：このブラウザは音声入力に未対応です"); return; }
    const rec = new SR() as SpeechRecognition;
    rec.lang = "en-US"; rec.continuous = true; rec.interimResults = false;
    partsRef.current = [];
    stoppingRef.current = false;
    rec.onresult = (e: SpeechRecognitionEvent) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) partsRef.current.push(e.results[i][0].transcript);
      }
      setTranscript(partsRef.current.join(" "));
    };
    rec.onerror = (e) => {
      if (e.error === "no-speech") return; // Ignore silence timeouts
      stoppingRef.current = true;
      setRecording(false);
      onError?.("音声認識エラー。もう一度お試しください。");
    };
    rec.onend = () => {
      // If user didn't manually stop, restart to keep listening
      if (!stoppingRef.current && recRef.current === rec) {
        try { rec.start(); } catch { setRecording(false); }
      }
    };
    recRef.current = rec;
    rec.start();
    setRecording(true);
    setTranscript("");
  }, []);

  const stop = useCallback(() => {
    stoppingRef.current = true;
    recRef.current?.stop();
    setRecording(false);
  }, []);

  const getText = useCallback(() => partsRef.current.join(" "), []);
  const reset = useCallback(() => { setTranscript(""); partsRef.current = []; }, []);

  return { recording, transcript, start, stop, reset, getText };
}

// ─── ScoreRing ────────────────────────────────────────────────────
function ScoreRing({ score, label, color }: { score: number; label: string; color: string }) {
  const r = 28, c = 2 * Math.PI * r, pct = (score / 10) * c;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 5 }}>
      <svg width="70" height="70" style={{ transform: "rotate(-90deg)" }}>
        <circle cx="35" cy="35" r={r} fill="none" stroke="#1a1a2e" strokeWidth="5" />
        <circle cx="35" cy="35" r={r} fill="none" stroke={color} strokeWidth="5"
          strokeDasharray={`${pct} ${c}`} strokeLinecap="round"
          style={{ transition: "stroke-dasharray 1s cubic-bezier(.4,0,.2,1)" }} />
        <text x="35" y="40" textAnchor="middle" fill="#f0f0f0" fontSize="14" fontWeight="700"
          style={{ transform: "rotate(90deg) translate(0,-70px)", fontFamily: "monospace" }}>{score}</text>
      </svg>
      <span style={{ fontSize: 10, color: "#555", letterSpacing: "0.1em", textTransform: "uppercase", fontFamily: "monospace" }}>{label}</span>
    </div>
  );
}

// ─── FlashCard ────────────────────────────────────────────────────
function FlashCard({ word, onNext, onPrev, index, total, mode }: {
  word: Word; onNext: () => void; onPrev: () => void;
  index: number; total: number; mode: string;
}) {
  const [flipped, setFlipped] = useState(false);
  useEffect(() => setFlipped(false), [word, mode]);

  const q = mode === "en→jp" ? word.word : word.japanese;
  const qLabel = mode === "en→jp" ? "English" : "Japanese";
  const qSub = mode === "en→jp" ? word.pos : null;
  const a = mode === "en→jp" ? word.japanese : word.word;
  const aLabel = mode === "en→jp" ? "Japanese" : "English";

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 18 }}>
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", justifyContent: "center" }}>
        {Array.from({ length: total }).map((_, i) => (
          <div key={i} style={{ width: 6, height: 6, borderRadius: "50%", background: i === index ? "#f59e0b" : "#2a2a3e", transition: "background 0.2s" }} />
        ))}
      </div>
      {!flipped && (
        <div onClick={() => { if (mode === "en→jp") speak(word.word); setFlipped(true); }}
          style={{ width: "100%", minHeight: 190, borderRadius: 16, cursor: "pointer", background: "#111120", border: "2px solid #2a2a3e", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 26, boxSizing: "border-box", textAlign: "center" }}>
          <div style={{ fontSize: 10, color: "#555", marginBottom: 12, letterSpacing: "0.1em", textTransform: "uppercase", fontFamily: "monospace" }}>{qLabel} — タップして答えを確認</div>
          <div style={{ fontSize: 26, fontWeight: 700, color: "#f0f0f8", lineHeight: 1.4 }}>{q}</div>
          {qSub && <div style={{ fontSize: 11, color: "#666", marginTop: 8, fontStyle: "italic", fontFamily: "monospace" }}>{qSub}</div>}
        </div>
      )}
      {flipped && (
        <div onClick={() => setFlipped(false)}
          style={{ width: "100%", minHeight: 190, borderRadius: 16, cursor: "pointer", background: "#0f1a2e", border: "2px solid #60a5fa", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 26, boxSizing: "border-box", textAlign: "center", boxShadow: "0 0 24px rgba(96,165,250,0.07)", animation: "flipIn 0.2s ease" }}>
          <div style={{ fontSize: 10, color: "#60a5fa", marginBottom: 12, letterSpacing: "0.1em", textTransform: "uppercase", fontFamily: "monospace" }}>{aLabel} — タップで問題に戻る</div>
          <div style={{ fontSize: 24, fontWeight: 700, color: "#60a5fa", lineHeight: 1.4 }}>{a}</div>
          {word.example && (
            <div style={{ fontSize: 12, color: "#557", marginTop: 12, lineHeight: 1.7, fontStyle: "italic", maxWidth: 280, borderTop: "1px solid #1a2a3e", paddingTop: 10 }}>
              <span style={{ fontSize: 10, color: "#444", fontFamily: "monospace", display: "block", marginBottom: 3 }}>例文</span>
              {word.example}
            </div>
          )}
          {mode === "jp→en" && (
            <button onClick={e => { e.stopPropagation(); speak(word.word); }}
              style={{ marginTop: 12, background: "#1a2a3e", border: "1px solid #2a3a5e", borderRadius: 8, color: "#60a5fa", padding: "6px 14px", cursor: "pointer", fontSize: 12, fontWeight: 600 }}>
              🔊 発音を聞く
            </button>
          )}
        </div>
      )}
      <div style={{ display: "flex", gap: 10, width: "100%" }}>
        <button onClick={onPrev} disabled={index === 0} style={{ flex: 1, padding: "11px", background: "#1a1a2e", border: "1px solid #2a2a3e", borderRadius: 10, color: index === 0 ? "#252535" : "#aaa", cursor: index === 0 ? "default" : "pointer", fontSize: 13 }}>← Prev</button>
        <button onClick={() => speak(word.word)} style={{ padding: "11px 16px", background: "#1a1a2e", border: "1px solid #2a2a3e", borderRadius: 10, color: "#f59e0b", cursor: "pointer", fontSize: 15 }}>🔊</button>
        <button onClick={onNext} disabled={index === total - 1} style={{ flex: 1, padding: "11px", background: "#1a1a2e", border: "1px solid #2a2a3e", borderRadius: 10, color: index === total - 1 ? "#252535" : "#aaa", cursor: index === total - 1 ? "default" : "pointer", fontSize: 13 }}>Next →</button>
      </div>
    </div>
  );
}

// ─── AppNav ───────────────────────────────────────────────────────
const NAV: [string, string][] = [["library","Library"],["add","＋ Add"],["practice","Practice"],["flashcard","Flash"]];
function AppNav({ current, onNav }: { current: string; onNav: (v: string) => void }) {
  return (
    <header style={S.header}>
      <span style={S.logo}>Speak<span style={S.accent}>Bank</span></span>
      <nav style={S.nav}>{NAV.map(([v,l]) => <button key={v} style={S.nb(current===v)} onClick={() => onNav(v)}>{l}</button>)}</nav>
    </header>
  );
}

// ─── SessionSummary ───────────────────────────────────────────────
interface LogEntry { scores: Record<string, number>; avg: number }
function SessionSummary({ log, onClose }: { log: LogEntry[]; onClose: () => void }) {
  if (!log.length) return null;
  const avgKey = (key: string) => Math.round(log.reduce((s, e) => s + (e.scores[key] || 0), 0) / log.length);
  const overall = Math.round(log.reduce((s, e) => s + e.avg, 0) / log.length);
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: 20 }}>
      <div style={{ background: "#0e0e1e", border: "1px solid #1a1a2e", borderRadius: 20, padding: 28, maxWidth: 400, width: "100%", animation: "fadeIn 0.3s ease" }}>
        <div style={{ textAlign: "center", marginBottom: 22 }}>
          <div style={{ fontSize: 40, marginBottom: 8 }}>{overall >= 8 ? "🎉" : overall >= 6 ? "💪" : "📈"}</div>
          <div style={{ fontSize: 20, fontWeight: 700, color: "#f0f0f8" }}>今日のセッション</div>
          <div style={{ fontSize: 13, color: "#555", marginTop: 4, fontFamily: "monospace" }}>{log.length}問完了</div>
        </div>
        <div style={{ display: "flex", justifyContent: "center", gap: 18, marginBottom: 22, padding: "16px 0", background: "#0a0a14", borderRadius: 12 }}>
          <ScoreRing score={avgKey("grammar")} label="Grammar" color="#60a5fa" />
          <ScoreRing score={avgKey("vocabulary")} label="Vocab" color="#f59e0b" />
          <ScoreRing score={avgKey("structure")} label="Structure" color="#a78bfa" />
        </div>
        <div style={{ fontSize: 24, fontWeight: 800, textAlign: "center", color: overall >= 8 ? "#22c55e" : overall >= 6 ? "#f59e0b" : "#60a5fa", marginBottom: 20, fontFamily: "monospace" }}>
          Avg {overall}/10
        </div>
        <button style={{ ...S.btn("primary"), width: "100%", padding: 14 }} onClick={onClose}>閉じる</button>
      </div>
    </div>
  );
}

// ─── PracticeView ─────────────────────────────────────────────────
function PracticeView({ sentences, themes, selectedTheme, setSelectedTheme, onNav }: {
  sentences: Sentence[]; themes: string[];
  selectedTheme: string | null; setSelectedTheme: (t: string | null) => void;
  onNav: (v: string) => void;
}) {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [qIdx, setQIdx] = useState(0);
  const [loadingQ, setLoadingQ] = useState(false);
  const [genFailed, setGenFailed] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [showPassage, setShowPassage] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackResult | null>(null);
  const [loadingFb, setLoadingFb] = useState(false);
  const [error, setError] = useState("");
  const [sessionLog, setSessionLog] = useState<LogEntry[]>([]);
  const [showSummary, setShowSummary] = useState(false);
  const [shadowStep, setShadowStep] = useState(false);
  const { recording, transcript, start, stop, reset, getText } = useSpeechRecognition();

  const activeTheme = selectedTheme || "General English";
  const themeSentences = useMemo(
    () => selectedTheme ? sentences.filter(s => s.theme === selectedTheme) : sentences,
    [selectedTheme, sentences]
  );
  const currentQ = questions[qIdx];

  const runGenerate = useCallback(async (theme: string, passages: Sentence[]) => {
    if (!passages.length) return;
    setQuestions([]); setQIdx(0); setGenFailed(false);
    setFeedback(null); setShadowStep(false);
    reset(); setError("");
    setShowHint(false); setShowPassage(false);
    setLoadingQ(true);
    try {
      const qs = await generateQuestions(theme, passages);
      setQuestions(qs);
    } catch {
      setGenFailed(true);
      setError("質問の生成に失敗しました。もう一度お試しください。");
    }
    setLoadingQ(false);
  }, [reset]);

  useEffect(() => {
    runGenerate(activeTheme, themeSentences);
    // Only regenerate when theme selection changes
  }, [selectedTheme, activeTheme, themeSentences, runGenerate]);

  const resetForNext = useCallback(() => {
    reset(); setFeedback(null); setShadowStep(false);
    setShowHint(false); setShowPassage(false); setError("");
  }, [reset]);

  const handleFetchFeedback = useCallback(async (spokenText: string) => {
    if (!spokenText || !currentQ) return;
    setLoadingFb(true); setError("");
    try {
      const fb = await getQuestionFeedback(currentQ.question_ja, currentQ.hint_phrases || [], spokenText, activeTheme);
      setFeedback(fb);
      const scores = { grammar: fb.grammar.score, vocabulary: fb.vocabulary.score, structure: fb.structure.score };
      const avg = Math.round(Object.values(scores).reduce((s, v) => s + v, 0) / 3);
      setSessionLog(prev => [...prev, { scores, avg }]);
    } catch {
      setError("フィードバック取得に失敗しました。");
    }
    setLoadingFb(false);
  }, [currentQ, activeTheme]);

  const handleStopAndFeedback = useCallback(() => {
    const text = getText();
    stop();
    if (text && !feedback && !loadingFb && !shadowStep) {
      handleFetchFeedback(text);
    }
  }, [stop, getText, feedback, loadingFb, shadowStep, handleFetchFeedback]);

  const handleNext = () => {
    if (qIdx === questions.length - 1) { setShowSummary(true); }
    else { setQIdx(i => i + 1); resetForNext(); }
  };

  return (
    <div style={S.app}>
      <AppNav current="practice" onNav={onNav} />
      {showSummary && <SessionSummary log={sessionLog} onClose={() => { setShowSummary(false); setSessionLog([]); setQIdx(0); resetForNext(); }} />}
      <main style={S.main}>
        <p style={S.secTitle}>Practice Theme</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginBottom: 20 }}>
          <button style={S.chip(!selectedTheme)} onClick={() => setSelectedTheme(null)}>All</button>
          {themes.filter(t => sentences.some(s => s.theme === t)).map(t => (
            <button key={t} style={S.chip(selectedTheme === t)} onClick={() => setSelectedTheme(t === selectedTheme ? null : t)}>{t}</button>
          ))}
        </div>

        {sessionLog.length > 0 && questions.length > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16, padding: "10px 14px", background: "#0e0e1e", borderRadius: 10, border: "1px solid #1a1a2e" }}>
            <span style={{ fontSize: 11, color: "#555", fontFamily: "monospace", whiteSpace: "nowrap" }}>TODAY {sessionLog.length}問</span>
            <div style={{ flex: 1, height: 4, background: "#1a1a2e", borderRadius: 2 }}>
              <div style={{ height: "100%", width: `${Math.min(100, (sessionLog.length / questions.length) * 100)}%`, background: "#f59e0b", borderRadius: 2, transition: "width 0.4s" }} />
            </div>
            <span style={{ fontSize: 11, color: "#f59e0b", fontFamily: "monospace" }}>avg {Math.round(sessionLog.reduce((s, e) => s + e.avg, 0) / sessionLog.length)}/10</span>
          </div>
        )}

        {themeSentences.length === 0 ? (
          <div style={S.empty}><div style={{ fontSize: 44, marginBottom: 10 }}>🎤</div><p style={{ color: "#444" }}>このテーマの例文がありません</p></div>
        ) : loadingQ ? (
          <div style={{ ...S.empty, color: "#555" }}><div style={{ fontSize: 36, marginBottom: 14, animation: "spin 1.5s linear infinite", display: "inline-block" }}>⚙️</div><p>質問を生成中...</p></div>
        ) : genFailed ? (
          <div style={{ textAlign: "center", padding: "40px 0" }}>
            <div style={{ fontSize: 36, marginBottom: 12 }}>⚠️</div>
            <p style={{ color: "#f87171", marginBottom: 16 }}>質問の生成に失敗しました</p>
            <button style={S.btn("primary")} onClick={() => runGenerate(activeTheme, themeSentences)}>もう一度試す</button>
          </div>
        ) : questions.length === 0 ? null : (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <p style={{ ...S.secTitle, marginBottom: 0 }}>Q {qIdx + 1} / {questions.length}</p>
              <div style={{ display: "flex", gap: 6 }}>
                <button style={{ ...S.btn(), padding: "6px 12px", fontSize: 12 }} onClick={() => { setQIdx(i => Math.max(0, i-1)); resetForNext(); }} disabled={qIdx === 0}>←</button>
                <button style={{ ...S.btn(), padding: "6px 12px", fontSize: 12 }} onClick={() => { setQIdx(i => Math.min(questions.length-1, i+1)); resetForNext(); }} disabled={qIdx === questions.length-1}>→</button>
                <button style={{ ...S.btn(), padding: "6px 12px", fontSize: 11 }} onClick={() => runGenerate(activeTheme, themeSentences)} title="再生成">↺</button>
              </div>
            </div>

            <div style={{ ...S.card, borderColor: "#2a1a4a", background: "#0e0c1e", marginBottom: 14 }}>
              {currentQ.type && (() => {
                const ts = Q_TYPE_STYLE[currentQ.type] || Q_TYPE_STYLE["情報説明"];
                return <span style={{ fontSize: 10, background: ts.bg, border: `1px solid ${ts.border}`, color: ts.text, borderRadius: 6, padding: "2px 8px", fontFamily: "monospace", letterSpacing: "0.06em", marginBottom: 10, display: "inline-block" }}>{currentQ.type}</span>;
              })()}
              <div style={{ fontSize: 19, fontWeight: 700, color: "#f0f0f8", lineHeight: 1.6, marginTop: 8, marginBottom: 8 }}>{currentQ.question_ja}</div>
              {currentQ.situation_ja && <div style={{ fontSize: 13, color: "#776699", lineHeight: 1.7, borderTop: "1px solid #1e1830", paddingTop: 10 }}>💭 {currentQ.situation_ja}</div>}
            </div>

            <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
              <button style={{ ...S.btn(), flex: 1, fontSize: 12, padding: "9px", border: `1px solid ${showHint ? "#f59e0b" : "#22223a"}`, color: showHint ? "#f59e0b" : "#555" }} onClick={() => setShowHint(h => !h)}>
                💡 {showHint ? "ヒントを隠す" : "ヒント（フレーズ）"}
              </button>
              <button style={{ ...S.btn(), flex: 1, fontSize: 12, padding: "9px", border: `1px solid ${showPassage ? "#60a5fa" : "#22223a"}`, color: showPassage ? "#60a5fa" : "#555" }} onClick={() => setShowPassage(p => !p)}>
                📄 {showPassage ? "例文を隠す" : "例文を見る"}
              </button>
            </div>

            {showHint && currentQ.hint_phrases?.length > 0 && (
              <div style={{ ...S.card, background: "#130f00", borderColor: "#2a2000", marginBottom: 14, animation: "fadeIn 0.2s ease" }}>
                <div style={{ fontSize: 10, color: "#f59e0b", fontFamily: "monospace", marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.08em" }}>Hint Phrases</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {currentQ.hint_phrases.map((p, i) => (
                    <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, background: "#1a1500", border: "1px solid #2a2200", borderRadius: 8, padding: "5px 11px" }}>
                      <span style={{ fontSize: 13, color: "#e0c060" }}>{p}</span>
                      <button onClick={() => speak(p)} style={{ background: "none", border: "none", color: "#f59e0b", cursor: "pointer", fontSize: 12, padding: 0 }}>🔊</button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {showPassage && (
              <div style={{ ...S.card, background: "#080e1a", borderColor: "#1a2540", marginBottom: 14, animation: "fadeIn 0.2s ease" }}>
                <div style={{ fontSize: 10, color: "#60a5fa", fontFamily: "monospace", marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.08em" }}>Reference Passages</div>
                {themeSentences.slice(0, 3).map(s => (
                  <div key={s.id} style={{ borderTop: "1px solid #1a2030", paddingTop: 10, marginTop: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
                      <span style={{ fontSize: 10, color: "#334", fontFamily: "monospace" }}>{s.theme}</span>
                      <button onClick={() => speak(s.text, 0.85)} style={{ background: "none", border: "none", color: "#60a5fa", cursor: "pointer", fontSize: 12 }}>🔊</button>
                    </div>
                    <div style={{ fontSize: 13, color: "#7090b0", lineHeight: 1.8, maxHeight: 90, overflowY: "auto" }}>{s.text}</div>
                  </div>
                ))}
              </div>
            )}

            {!feedback && (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, marginBottom: 20 }}>
                <button style={S.micBtn(recording)} onClick={recording ? handleStopAndFeedback : () => start(setError)}>
                  {recording ? "⏹" : "🎤"}
                </button>
                <div style={{ fontSize: 13, color: recording ? "#ef4444" : "#444" }}>
                  {recording ? "録音中 — 停止ボタンでフィードバック取得" : transcript ? "もう一度話す" : "英語で答えてみよう"}
                </div>
                {transcript && !recording && (
                  <>
                    <div style={{ ...S.card, background: "#0d0d20", borderColor: "#1e1e3e", fontSize: 14, color: "#b0b0d0", fontStyle: "italic", lineHeight: 1.8, width: "100%", boxSizing: "border-box" }}>
                      &ldquo;{transcript}&rdquo;
                    </div>
                    {!loadingFb && (
                      <button style={{ ...S.btn("primary"), fontSize: 13, padding: "10px 24px" }} onClick={() => handleFetchFeedback(transcript)}>
                        📝 フィードバックを取得
                      </button>
                    )}
                  </>
                )}
                {loadingFb && (
                  <div style={{ fontSize: 13, color: "#555", display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ animation: "spin 1s linear infinite", display: "inline-block" }}>⚙️</span> フィードバック取得中...
                  </div>
                )}
              </div>
            )}

            {error && <div style={S.err}>{error}</div>}

            {feedback && (
              <div style={{ animation: "fadeIn 0.4s ease" }}>
                <div style={{ display: "flex", justifyContent: "center", gap: 16, padding: "16px 0", background: "#0e0e1e", borderRadius: 14, border: "1px solid #1a1a2e", marginBottom: 14 }}>
                  <ScoreRing score={feedback.grammar.score} label="Grammar" color="#60a5fa" />
                  <ScoreRing score={feedback.vocabulary.score} label="Vocab" color="#f59e0b" />
                  <ScoreRing score={feedback.structure.score} label="Structure" color="#a78bfa" />
                </div>
                {([["grammar","📐 Grammar","#60a5fa"],["vocabulary","📚 Vocabulary","#f59e0b"],["structure","🏗️ Structure","#a78bfa"]] as [keyof FeedbackResult, string, string][]).map(([key, label, color]) => (
                  <div key={key} style={{ ...S.card, borderLeft: `3px solid ${color}`, marginBottom: 8 }}>
                    <div style={{ fontSize: 10, color, marginBottom: 5, fontWeight: 700, fontFamily: "monospace" }}>{label} — {(feedback[key] as {score:number}).score}/10</div>
                    <div style={{ fontSize: 13, color: "#c0c0d8", lineHeight: 1.75 }}>{(feedback[key] as {comment:string}).comment}</div>
                  </div>
                ))}
                <div style={{ ...S.card, textAlign: "center", fontSize: 13, color: "#888", lineHeight: 1.7, marginBottom: 14 }}>{feedback.overall}</div>
                {feedback.improved_answer && (
                  <div style={{ ...S.card, background: "#0b180f", borderColor: "#1a3020", marginBottom: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                      <span style={{ fontSize: 10, color: "#22c55e", fontWeight: 700, fontFamily: "monospace" }}>✨ Model Answer</span>
                      <button onClick={() => speak(feedback.improved_answer, 0.85)} style={{ background: "#0f2018", border: "1px solid #1a3a20", borderRadius: 7, color: "#22c55e", padding: "5px 12px", cursor: "pointer", fontSize: 12 }}>🔊 Listen</button>
                    </div>
                    <div style={{ fontSize: 14, color: "#a0d0b0", lineHeight: 1.85 }}>{feedback.improved_answer}</div>
                    {!shadowStep ? (
                      <button onClick={() => { speak(feedback.improved_answer, 0.82); setShadowStep(true); reset(); }} style={{ ...S.btn("ghost"), width: "100%", marginTop: 12, fontSize: 13, padding: "10px" }}>
                        🎯 このModel Answerを音読してみる
                      </button>
                    ) : (
                      <div style={{ marginTop: 12 }}>
                        <div style={{ fontSize: 12, color: "#22c55e", marginBottom: 10, textAlign: "center" }}>音声を聞いたら、真似して話してみよう</div>
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                          <button style={S.micBtn(recording)} onClick={recording ? stop : () => start(setError)}>{recording ? "⏹" : "🎤"}</button>
                          {recording && <div style={{ fontSize: 12, color: "#ef4444" }}>録音中（採点なし）...</div>}
                          {transcript && !recording && <div style={{ fontSize: 13, color: "#a0d0b0", fontStyle: "italic", textAlign: "center" }}>&ldquo;{transcript}&rdquo;</div>}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                <div style={{ display: "flex", gap: 10, marginBottom: 8 }}>
                  <button style={{ ...S.btn("ghost"), flex: 1 }} onClick={resetForNext}>🔄 再挑戦</button>
                  <button style={{ ...S.btn("primary"), flex: 1 }} onClick={handleNext}>
                    {qIdx === questions.length - 1 ? "結果を見る 🏁" : "次の質問 →"}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

// ─── ExpandableText ──────────────────────────────────────────────
function ExpandableText({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const needsTruncation = text.length > 200;
  return (
    <div style={{ fontSize: 14, color: "#c0c0d8", lineHeight: 1.7, marginBottom: 10 }}>
      {expanded || !needsTruncation ? text : `${text.slice(0, 200)}...`}
      {needsTruncation && (
        <button onClick={() => setExpanded(e => !e)} style={{ background: "none", border: "none", color: "#f59e0b", cursor: "pointer", fontSize: 12, marginLeft: 6, fontFamily: "monospace" }}>
          {expanded ? "▲ 閉じる" : "▼ 全文を見る"}
        </button>
      )}
    </div>
  );
}

// ─── Main App ─────────────────────────────────────────────────────
export default function SpeakBank() {
  const [hydrated, setHydrated] = useState(false);
  const [data, setData] = useState<AppData>({ sentences: [], themes: [...DEFAULT_THEMES] });
  const [view, setView] = useState("library");
  const [selectedTheme, setSelectedTheme] = useState<string | null>(null);
  const [newText, setNewText] = useState("");
  const [newThemeSel, setNewThemeSel] = useState("");
  const [newThemeNew, setNewThemeNew] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [fcSentence, setFcSentence] = useState<Sentence | null>(null);
  const [fcIdx, setFcIdx] = useState(0);
  const [fcMode, setFcMode] = useState("en→jp");
  const [fcShuffle, setFcShuffle] = useState(false);
  const [fcShuffleKey, setFcShuffleKey] = useState(0);
  const [error, setError] = useState("");

  // Load from localStorage on mount
  useEffect(() => { setData(loadData()); setHydrated(true); }, []);

  // Flashcard words (must be before any early return to respect Rules of Hooks)
  const allWords = useMemo(() => {
    const words = fcSentence ? fcSentence.words || [] : data.sentences.flatMap(s => (s.words || []).map(w => ({ ...w })));
    if (!fcShuffle) return words;
    const shuffled = [...words];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }, [fcSentence, data.sentences, fcShuffle, fcShuffleKey]);
  const fcWord = allWords[fcIdx] ?? null;

  const persist = (sentences: Sentence[], themes?: string[]) => {
    const updated: AppData = { sentences, themes: themes ?? data.themes };
    saveData(updated);
    setData(updated);
  };

  const handleNav = (v: string) => { setView(v); setError(""); };

  const handleAdd = async () => {
    const text = newText.trim();
    const theme = newThemeNew.trim() || newThemeSel;
    if (!text || !theme) { setError("例文とテーマを入力してください"); return; }
    setExtracting(true); setError("");
    try {
      const words = await extractWords(text);
      const newS: Sentence = { id: Date.now(), text, theme, words: words as Word[], practiced: false, createdAt: new Date().toLocaleDateString("ja-JP") };
      const updatedThemes = newThemeNew.trim() && !data.themes.includes(theme) ? [...data.themes, theme] : data.themes;
      persist([...data.sentences, newS], updatedThemes);
      setNewText(""); setNewThemeSel(""); setNewThemeNew("");
      setView("library");
    } catch { setError("単語抽出に失敗しました。もう一度お試しください。"); }
    setExtracting(false);
  };

  if (!hydrated) return <div style={{ background: "#0a0a12", minHeight: "100dvh" }} />;

  if (view === "library") {
    const filtered = selectedTheme ? data.sentences.filter(s => s.theme === selectedTheme) : data.sentences;
    return (
      <div style={S.app}>
        <AppNav current="library" onNav={handleNav} />
        <main style={S.main}>
          <p style={S.secTitle}>Themes</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginBottom: 20 }}>
            <button style={S.chip(!selectedTheme)} onClick={() => setSelectedTheme(null)}>All ({data.sentences.length})</button>
            {data.themes.filter(t => data.sentences.some(s => s.theme === t)).map(t => (
              <button key={t} style={S.chip(selectedTheme === t)} onClick={() => setSelectedTheme(selectedTheme === t ? null : t)}>
                {t} ({data.sentences.filter(s => s.theme === t).length})
              </button>
            ))}
          </div>
          <p style={S.secTitle}>Sentences{selectedTheme ? ` — ${selectedTheme}` : ""}</p>
          {filtered.length === 0 ? (
            <div style={S.empty}><div style={{ fontSize: 44, marginBottom: 10 }}>📝</div><p style={{ color: "#444" }}>「＋ Add」から例文を追加してください</p></div>
          ) : filtered.map(s => (
            <div key={s.id} style={S.card}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
                <div style={{ display: "flex", gap: 7, flexWrap: "wrap", alignItems: "center" }}>
                  <span style={{ background: "#1a1a2e", borderRadius: 5, padding: "2px 9px", fontSize: 11, color: "#666", fontFamily: "monospace" }}>{s.theme}</span>
                  {s.practiced && <span style={{ fontSize: 11, color: "#22c55e", background: "#0b1f0f", border: "1px solid #1a3a1f", borderRadius: 4, padding: "2px 8px" }}>✓ Practiced</span>}
                  <span style={{ fontSize: 11, color: "#333", fontFamily: "monospace" }}>{s.createdAt}</span>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button onClick={() => speak(s.text, 0.85)} style={{ background: "none", border: "none", color: "#f59e0b", cursor: "pointer", fontSize: 15 }}>🔊</button>
                  <button onClick={() => { setFcSentence(s); setFcIdx(0); setView("flashcard"); }} style={{ background: "none", border: "none", color: "#60a5fa", cursor: "pointer", fontSize: 13, fontFamily: "monospace" }}>Cards</button>
                  <button onClick={() => persist(data.sentences.filter(x => x.id !== s.id))} style={{ background: "none", border: "none", color: "#333", cursor: "pointer", fontSize: 16 }}>×</button>
                </div>
              </div>
              <ExpandableText text={s.text} />
              {s.words?.length > 0 && (
                <div>
                  <span style={{ fontSize: 10, color: "#444", fontFamily: "monospace", marginRight: 6 }}>WORDS</span>
                  {s.words.slice(0, 6).map(w => <span key={w.word} style={S.wordPill}>{w.word}</span>)}
                  {s.words.length > 6 && <span style={{ ...S.wordPill, color: "#555" }}>+{s.words.length - 6}</span>}
                </div>
              )}
            </div>
          ))}
        </main>
      </div>
    );
  }

  if (view === "add") return (
    <div style={S.app}>
      <AppNav current="add" onNav={handleNav} />
      <main style={S.main}>
        <p style={S.secTitle}>Add Sentence</p>
        <div style={{ ...S.card, display: "flex", flexDirection: "column", gap: 16 }}>
          <div>
            <label style={S.label}>English Passage（約1分のスピーチ量）</label>
            <textarea style={{ ...S.input, minHeight: 200 }} placeholder={"e.g.\n\nGood morning, everyone...\n\n（約150〜200語が目安）"} value={newText} onChange={e => setNewText(e.target.value)} />
            <div style={{ fontSize: 11, color: "#444", marginTop: 4, fontFamily: "monospace", textAlign: "right" }}>{newText.trim().split(/\s+/).filter(Boolean).length} words</div>
          </div>
          <div>
            <label style={S.label}>Theme（既存）</label>
            <select style={S.select} value={newThemeSel} onChange={e => setNewThemeSel(e.target.value)}>
              <option value="">-- 選択 --</option>
              {data.themes.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label style={S.label}>または新しいテーマ</label>
            <input type="text" style={{ ...S.input, minHeight: "auto", resize: "none" }} placeholder="例: Interview" value={newThemeNew} onChange={e => setNewThemeNew(e.target.value)} />
          </div>
          {error && <div style={S.err}>{error}</div>}
          <div style={{ background: "#0a1a0f", border: "1px solid #1a3020", borderRadius: 8, padding: "10px 14px", fontSize: 12, color: "#5a8a6a" }}>✦ 保存時にClaudeが重要単語を自動抽出します</div>
          <div style={{ display: "flex", gap: 10 }}>
            <button style={{ ...S.btn("primary"), flex: 1, padding: 14 }} onClick={handleAdd} disabled={extracting}>{extracting ? "単語を抽出中..." : "💾 Save & Extract Words"}</button>
            <button style={S.btn()} onClick={() => { setView("library"); setError(""); }}>Cancel</button>
          </div>
        </div>
      </main>
    </div>
  );

  if (view === "practice") return (
    <PracticeView sentences={data.sentences} themes={data.themes} selectedTheme={selectedTheme} setSelectedTheme={setSelectedTheme} onNav={handleNav} />
  );

  // Flashcard view
  return (
    <div style={S.app}>
      <AppNav current="flashcard" onNav={(v) => { handleNav(v); setFcSentence(null); setFcIdx(0); }} />
      <main style={S.main}>
        <p style={S.secTitle}>Word Source</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginBottom: 18 }}>
          <button style={S.chip(!fcSentence)} onClick={() => { setFcSentence(null); setFcIdx(0); }}>All ({data.sentences.flatMap(s => s.words || []).length} words)</button>
          {data.sentences.filter(s => s.words?.length).map(s => (
            <button key={s.id} style={S.chip(fcSentence?.id === s.id)} onClick={() => { setFcSentence(s); setFcIdx(0); }}>
              {s.theme} · {s.text.slice(0, 18)}… ({s.words.length})
            </button>
          ))}
        </div>
        {allWords.length === 0 ? (
          <div style={S.empty}><div style={{ fontSize: 44, marginBottom: 10 }}>🃏</div><p style={{ color: "#444" }}>まだ単語がありません</p></div>
        ) : (
          <>
            <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
              {["en→jp", "jp→en"].map(m => (
                <button key={m} style={{ ...S.chip(fcMode === m), flex: 1, borderRadius: 10, padding: "9px 0", fontSize: 12 }} onClick={() => { setFcMode(m); setFcIdx(0); }}>
                  {m === "en→jp" ? "🇬🇧 → 🇯🇵 English first" : "🇯🇵 → 🇬🇧 Japanese first"}
                </button>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8, marginBottom: 18 }}>
              <button style={{ ...S.chip(fcShuffle), flex: 1, borderRadius: 10, padding: "9px 0", fontSize: 12 }} onClick={() => { setFcShuffle(s => !s); setFcIdx(0); setFcShuffleKey(k => k + 1); }}>
                🔀 シャッフル {fcShuffle ? "ON" : "OFF"}
              </button>
            </div>
            {fcWord && (
              <>
                <FlashCard word={fcWord} index={fcIdx} total={allWords.length} mode={fcMode} onNext={() => setFcIdx(i => Math.min(allWords.length - 1, i + 1))} onPrev={() => setFcIdx(i => Math.max(0, i - 1))} />
                <div style={{ ...S.card, marginTop: 18 }}>
                  <div style={{ fontSize: 10, color: "#444", marginBottom: 10, fontFamily: "monospace", textTransform: "uppercase", letterSpacing: "0.1em" }}>Word Details</div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                    <span style={{ fontSize: 17, fontWeight: 700, color: "#f0f0f8" }}>{fcWord.word}</span>
                    <span style={{ fontSize: 11, color: "#555", fontStyle: "italic", fontFamily: "monospace" }}>{fcWord.pos}</span>
                  </div>
                  <div style={{ fontSize: 15, color: "#a0a0c0", marginBottom: 10 }}>{fcWord.japanese}</div>
                  <div style={{ fontSize: 13, color: "#666", lineHeight: 1.7, borderTop: "1px solid #1a1a2e", paddingTop: 10 }}>
                    <span style={{ color: "#444", fontFamily: "monospace", fontSize: 11, marginRight: 8 }}>EX.</span>
                    {fcWord.example}
                    <button onClick={() => speak(fcWord.example)} style={{ background: "none", border: "none", color: "#f59e0b", cursor: "pointer", marginLeft: 8, fontSize: 13 }}>🔊</button>
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
