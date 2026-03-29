import { Hono } from "hono";
import { ok } from "../utils/response";
import { requireString } from "../utils/validation";

const text = new Hono();

text.post("/analyze", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const input = requireString(body.text, "text");

  const words = input
    .replace(/[^\w\s'-]/g, " ")
    .split(/\s+/)
    .filter((w: string) => w.length > 0);

  const sentences = input
    .split(/[.!?]+/)
    .map((s: string) => s.trim())
    .filter((s: string) => s.length > 0);

  const paragraphs = input
    .split(/\n\s*\n/)
    .map((p: string) => p.trim())
    .filter((p: string) => p.length > 0);

  const syllableCount = words.reduce(
    (sum: number, w: string) => sum + countSyllables(w),
    0,
  );

  const wordCount = words.length;
  const sentenceCount = Math.max(sentences.length, 1);
  const avgWordsPerSentence = wordCount / sentenceCount;
  const avgSyllablesPerWord = wordCount > 0 ? syllableCount / wordCount : 0;

  const fleschReading =
    206.835 - 1.015 * avgWordsPerSentence - 84.6 * avgSyllablesPerWord;
  const fleschKincaid =
    0.39 * avgWordsPerSentence + 11.8 * avgSyllablesPerWord - 15.59;

  const readingTimeMinutes = wordCount / 238;

  const keywordDensity = getKeywordDensity(words, 15);

  return ok(c, {
    characters: input.length,
    charactersNoSpaces: input.replace(/\s/g, "").length,
    words: wordCount,
    sentences: sentenceCount,
    paragraphs: paragraphs.length,
    syllables: syllableCount,
    readingTime: {
      minutes: Math.ceil(readingTimeMinutes),
      seconds: Math.round(readingTimeMinutes * 60),
    },
    readability: {
      fleschReadingEase: round(fleschReading, 1),
      fleschKincaidGrade: round(Math.max(0, fleschKincaid), 1),
      difficulty: getReadabilityLabel(fleschReading),
    },
    keywords: keywordDensity,
  });
});

text.post("/slug", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const input = requireString(body.text, "text", 500);

  const slug = input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  return ok(c, { original: input, slug });
});

text.get("/", (c) =>
  ok(c, {
    description: "Text Analytics",
    endpoints: [
      "POST /text/analyze - Full text analysis",
      "POST /text/slug - Generate URL slug",
    ],
  }),
);

function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (w.length <= 2) return 1;
  let count = 0;
  const vowels = "aeiouy";
  let prevVowel = false;
  for (const ch of w) {
    const isVowel = vowels.includes(ch);
    if (isVowel && !prevVowel) count++;
    prevVowel = isVowel;
  }
  if (w.endsWith("e") && count > 1) count--;
  return Math.max(1, count);
}

function getKeywordDensity(
  words: string[],
  topN: number,
): Array<{ word: string; count: number; density: number }> {
  const STOP_WORDS = new Set([
    "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for",
    "of", "with", "by", "from", "is", "it", "that", "this", "was", "are",
    "be", "has", "had", "have", "will", "would", "could", "should", "may",
    "can", "do", "did", "not", "so", "if", "as", "its", "his", "her",
    "he", "she", "they", "we", "you", "i", "my", "your", "our", "their",
    "what", "which", "who", "when", "where", "how", "all", "each", "been",
    "than", "then", "them", "these", "those", "some", "any", "no", "just",
  ]);

  const freq = new Map<string, number>();
  for (const w of words) {
    const lower = w.toLowerCase();
    if (lower.length < 2 || STOP_WORDS.has(lower)) continue;
    freq.set(lower, (freq.get(lower) || 0) + 1);
  }

  const total = words.length || 1;
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN)
    .map(([word, count]) => ({
      word,
      count,
      density: round((count / total) * 100, 2),
    }));
}

function getReadabilityLabel(score: number): string {
  if (score >= 90) return "Very Easy";
  if (score >= 80) return "Easy";
  if (score >= 70) return "Fairly Easy";
  if (score >= 60) return "Standard";
  if (score >= 50) return "Fairly Difficult";
  if (score >= 30) return "Difficult";
  return "Very Confusing";
}

function round(n: number, decimals: number): number {
  const f = Math.pow(10, decimals);
  return Math.round(n * f) / f;
}

export default text;
