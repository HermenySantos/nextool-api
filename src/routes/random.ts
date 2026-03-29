import { Hono } from "hono";
import { ok } from "../utils/response";
import { optionalInt } from "../utils/validation";

const random = new Hono();

random.get("/uuid", (c) => {
  const count = optionalInt(c.req.query("count"), "count", 1, 100, 1);
  const uuids: string[] = [];
  for (let i = 0; i < count; i++) uuids.push(crypto.randomUUID());
  return ok(c, count === 1 ? { uuid: uuids[0] } : { uuids });
});

random.get("/password", (c) => {
  const length = optionalInt(c.req.query("length"), "length", 4, 128, 16);
  const count = optionalInt(c.req.query("count"), "count", 1, 50, 1);
  const includeSymbols = c.req.query("symbols") !== "false";
  const includeNumbers = c.req.query("numbers") !== "false";
  const includeUppercase = c.req.query("uppercase") !== "false";

  let charset = "abcdefghijklmnopqrstuvwxyz";
  if (includeUppercase) charset += "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  if (includeNumbers) charset += "0123456789";
  if (includeSymbols) charset += "!@#$%^&*()-_=+[]{}|;:,.<>?";

  const passwords: string[] = [];
  for (let i = 0; i < count; i++) {
    passwords.push(generatePassword(charset, length));
  }

  return ok(c, count === 1 ? { password: passwords[0] } : { passwords });
});

random.get("/lorem", (c) => {
  const paragraphs = optionalInt(c.req.query("paragraphs"), "paragraphs", 1, 20, 3);
  const result: string[] = [];

  for (let i = 0; i < paragraphs; i++) {
    const sentenceCount = 3 + randomInt(5);
    const sentences: string[] = [];
    for (let s = 0; s < sentenceCount; s++) {
      sentences.push(generateSentence());
    }
    result.push(sentences.join(" "));
  }

  return ok(c, { paragraphs: result, count: paragraphs });
});

random.get("/color", (c) => {
  const count = optionalInt(c.req.query("count"), "count", 1, 50, 1);
  const colors: Array<{ hex: string; rgb: { r: number; g: number; b: number } }> = [];

  for (let i = 0; i < count; i++) {
    const r = randomInt(256);
    const g = randomInt(256);
    const b = randomInt(256);
    colors.push({
      hex: `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`,
      rgb: { r, g, b },
    });
  }

  return ok(c, count === 1 ? colors[0] : { colors });
});

random.get("/number", (c) => {
  const min = optionalInt(c.req.query("min"), "min", -1e9, 1e9, 0);
  const max = optionalInt(c.req.query("max"), "max", -1e9, 1e9, 100);
  const count = optionalInt(c.req.query("count"), "count", 1, 1000, 1);

  const numbers: number[] = [];
  for (let i = 0; i < count; i++) {
    numbers.push(min + randomInt(max - min + 1));
  }

  return ok(c, count === 1 ? { number: numbers[0] } : { numbers });
});

random.get("/", (c) =>
  ok(c, {
    description: "Random Data Generator",
    endpoints: [
      "GET /random/uuid?count=1",
      "GET /random/password?length=16&count=1&symbols=true&numbers=true&uppercase=true",
      "GET /random/lorem?paragraphs=3",
      "GET /random/color?count=1",
      "GET /random/number?min=0&max=100&count=1",
    ],
  }),
);

function generatePassword(charset: string, length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let result = "";
  for (let i = 0; i < length; i++) {
    result += charset[bytes[i]! % charset.length];
  }
  return result;
}

function randomInt(max: number): number {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return arr[0]! % max;
}

const LOREM_WORDS = [
  "lorem", "ipsum", "dolor", "sit", "amet", "consectetur", "adipiscing",
  "elit", "sed", "do", "eiusmod", "tempor", "incididunt", "ut", "labore",
  "et", "dolore", "magna", "aliqua", "enim", "ad", "minim", "veniam",
  "quis", "nostrud", "exercitation", "ullamco", "laboris", "nisi",
  "aliquip", "ex", "ea", "commodo", "consequat", "duis", "aute", "irure",
  "in", "reprehenderit", "voluptate", "velit", "esse", "cillum", "fugiat",
  "nulla", "pariatur", "excepteur", "sint", "occaecat", "cupidatat",
  "non", "proident", "sunt", "culpa", "qui", "officia", "deserunt",
  "mollit", "anim", "id", "est", "laborum", "porta", "nibh", "venenatis",
  "cras", "fermentum", "odio", "eu", "feugiat", "pretium", "vulputate",
  "sapien", "nec", "sagittis", "aliquam", "malesuada", "bibendum",
  "massa", "vitae", "tortor", "condimentum", "lacinia", "integer",
  "faucibus", "scelerisque", "augue", "interdum", "posuere",
];

function generateSentence(): string {
  const wordCount = 5 + randomInt(12);
  const words: string[] = [];
  for (let i = 0; i < wordCount; i++) {
    words.push(LOREM_WORDS[randomInt(LOREM_WORDS.length)]!);
  }
  words[0] = words[0]!.charAt(0).toUpperCase() + words[0]!.slice(1);
  return words.join(" ") + ".";
}

export default random;
