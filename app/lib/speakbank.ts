// ─── Types ───────────────────────────────────────────────────────
export interface Word {
  word: string;
  japanese: string;
  pos: string;
  example: string;
}

export interface Sentence {
  id: number;
  text: string;
  theme: string;
  words: Word[];
  practiced: boolean;
  createdAt: string;
}

export interface AppData {
  sentences: Sentence[];
  themes: string[];
}

// ─── Default data ─────────────────────────────────────────────────
export const DEFAULT_THEMES = [
  "Business",
  "Self-intro",
  "Negotiation",
  "Small talk",
  "Presentation",
];

const STORAGE_KEY = "speakbank_v1";

// ─── Persistence ──────────────────────────────────────────────────
export function loadData(): AppData {
  if (typeof window === "undefined") {
    return { sentences: [], themes: [...DEFAULT_THEMES] };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { sentences: [], themes: [...DEFAULT_THEMES] };
}

export function saveData(data: AppData): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {}
}

// ─── API helper (calls our /api/claude route) ─────────────────────
export async function callClaude(prompt: string, max_tokens = 1000): Promise<unknown> {
  const res = await fetch("/api/claude", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  const data = await res.json();
  const text = ((data.content || []) as { text?: string }[])
    .map((b) => b.text || "")
    .join("");
  return JSON.parse(text.replace(/```json|```/g, "").trim());
}

export async function extractWords(passageText: string): Promise<Word[]> {
  return callClaude(
    `Extract 6–10 key vocabulary words or phrases from this English passage worth memorizing.
Passage: """${passageText}"""
Return ONLY a JSON array (no markdown):
[{"word":"...","japanese":"...","pos":"...","example":"..."}]`,
    1000
  ) as Promise<Word[]>;
}

export interface Question {
  id: number;
  type: string;
  question_ja: string;
  situation_ja: string;
  hint_phrases: string[];
}

export async function generateQuestions(
  theme: string,
  passages: Sentence[]
): Promise<Question[]> {
  const summary = passages
    .slice(0, 5)
    .map((s) => `- ${s.text.slice(0, 140)}`)
    .join("\n");
  return callClaude(
    `You are an English speaking coach. Theme: "${theme}".
Student's saved passages:
${summary}

Generate exactly 5 questions in Japanese to prompt 30–60 second English responses.
Assign each a type: one of "情報説明", "意見を言う", "ロールプレイ".
Range from easier (#1) to harder (#5).
Hint phrases should come from the passages above where possible.

Return ONLY a JSON array (no markdown):
[{"id":1,"type":"情報説明","question_ja":"...","situation_ja":"...","hint_phrases":["...","...","..."]}]`,
    1400
  ) as Promise<Question[]>;
}

export interface FeedbackResult {
  grammar: { score: number; comment: string };
  vocabulary: { score: number; comment: string };
  pronunciation: { score: number; comment: string };
  content: { score: number; comment: string };
  overall: string;
  improved_answer: string;
}

export async function getQuestionFeedback(
  question: string,
  hintPhrases: string[],
  spokenText: string,
  theme: string
): Promise<FeedbackResult> {
  return callClaude(
    `English speaking coach. Theme: "${theme}".
Question (Japanese): "${question}"
Available hint phrases: ${hintPhrases.join(", ")}
Student said: "${spokenText}"

Return ONLY JSON (no markdown):
{
  "grammar":{"score":<1-10>,"comment":"<Japanese 1-2 sentences>"},
  "vocabulary":{"score":<1-10>,"comment":"<Japanese 1-2 sentences, note missed hint phrases>"},
  "pronunciation":{"score":<1-10>,"comment":"<Japanese 1-2 sentences>"},
  "content":{"score":<1-10>,"comment":"<Japanese 1-2 sentences>"},
  "overall":"<1 encouraging Japanese sentence>",
  "improved_answer":"<Better English answer 3-5 sentences using theme vocabulary>"
}`,
    1200
  ) as Promise<FeedbackResult>;
}

// ─── TTS ──────────────────────────────────────────────────────────
export function speak(text: string, rate = 0.88): void {
  if (!text || typeof window === "undefined") return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
  u.rate = rate;
  const voices = window.speechSynthesis.getVoices();
  const en =
    voices.find((v) => v.lang === "en-US" && v.localService) ||
    voices.find((v) => v.lang.startsWith("en"));
  if (en) u.voice = en;
  window.speechSynthesis.speak(u);
}
