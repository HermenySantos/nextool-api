import { Hono } from "hono";
import { ok, fail } from "../utils/response";
import { requireString, optionalInt } from "../utils/validation";

const json = new Hono();

json.post("/validate", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const input = requireString(body.json, "json");

  try {
    const parsed = JSON.parse(input);
    const type = Array.isArray(parsed) ? "array" : typeof parsed;
    return ok(c, { valid: true, type, keys: type === "object" ? Object.keys(parsed).length : null });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Unknown parse error";
    return ok(c, { valid: false, error: msg });
  }
});

json.post("/format", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const input = requireString(body.json, "json");
  const indent = optionalInt(body.indent, "indent", 0, 8, 2);

  try {
    const parsed = JSON.parse(input);
    const formatted = indent === 0
      ? JSON.stringify(parsed)
      : JSON.stringify(parsed, null, indent);
    return ok(c, { formatted, minified: JSON.stringify(parsed) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Invalid JSON";
    return fail(c, "PARSE_ERROR", msg, 422);
  }
});

json.post("/diff", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const aStr = requireString(body.a, "a");
  const bStr = requireString(body.b, "b");

  let a: unknown, b: unknown;
  try {
    a = JSON.parse(aStr);
  } catch {
    return fail(c, "PARSE_ERROR", "Field 'a' is not valid JSON", 422);
  }
  try {
    b = JSON.parse(bStr);
  } catch {
    return fail(c, "PARSE_ERROR", "Field 'b' is not valid JSON", 422);
  }

  const diffs = diffObjects(a, b, "");
  return ok(c, {
    identical: diffs.length === 0,
    differences: diffs.length,
    changes: diffs,
  });
});

json.post("/to-csv", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const input = requireString(body.json, "json");

  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    return fail(c, "PARSE_ERROR", "Invalid JSON", 422);
  }

  if (!Array.isArray(parsed)) {
    return fail(c, "NOT_ARRAY", "JSON must be an array of objects for CSV conversion", 422);
  }

  if (parsed.length === 0) {
    return ok(c, { csv: "", rows: 0 });
  }

  const headers = new Set<string>();
  for (const item of parsed) {
    if (typeof item === "object" && item !== null) {
      for (const key of Object.keys(item as Record<string, unknown>)) {
        headers.add(key);
      }
    }
  }

  const cols = [...headers];
  const csvRows: string[] = [cols.map(escapeCsv).join(",")];

  for (const item of parsed) {
    const obj = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const row = cols.map((col) => {
      const val = obj[col];
      return escapeCsv(val === undefined || val === null ? "" : String(val));
    });
    csvRows.push(row.join(","));
  }

  return ok(c, { csv: csvRows.join("\n"), rows: parsed.length, columns: cols });
});

json.get("/", (c) =>
  ok(c, {
    description: "JSON Utilities",
    endpoints: [
      "POST /json/validate - Validate JSON string",
      "POST /json/format - Format/minify JSON",
      "POST /json/diff - Compare two JSON objects",
      "POST /json/to-csv - Convert JSON array to CSV",
    ],
  }),
);

interface DiffEntry {
  path: string;
  type: "added" | "removed" | "changed" | "type_changed";
  oldValue?: unknown;
  newValue?: unknown;
}

function diffObjects(a: unknown, b: unknown, path: string): DiffEntry[] {
  if (a === b) return [];

  if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b)) {
    return [{ path: path || "(root)", type: "type_changed", oldValue: summarize(a), newValue: summarize(b) }];
  }

  if (typeof a !== "object" || a === null || b === null) {
    return [{ path: path || "(root)", type: "changed", oldValue: a, newValue: b }];
  }

  const diffs: DiffEntry[] = [];
  const aObj = a as Record<string, unknown>;
  const bObj = b as Record<string, unknown>;
  const allKeys = new Set([...Object.keys(aObj), ...Object.keys(bObj)]);

  for (const key of allKeys) {
    const childPath = path ? `${path}.${key}` : key;
    if (!(key in aObj)) {
      diffs.push({ path: childPath, type: "added", newValue: summarize(bObj[key]) });
    } else if (!(key in bObj)) {
      diffs.push({ path: childPath, type: "removed", oldValue: summarize(aObj[key]) });
    } else {
      diffs.push(...diffObjects(aObj[key], bObj[key], childPath));
    }
  }

  return diffs;
}

function summarize(val: unknown): unknown {
  if (typeof val === "string" && val.length > 100) return val.slice(0, 100) + "...";
  if (Array.isArray(val)) return `[Array(${val.length})]`;
  if (typeof val === "object" && val !== null) return `{Object(${Object.keys(val).length} keys)}`;
  return val;
}

function escapeCsv(val: string): string {
  if (val.includes(",") || val.includes('"') || val.includes("\n")) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export default json;
