import { httpsCallable } from "firebase/functions";
import { functions, auth } from "../firebase.js";

/** Haiku 3 (`claude-3-haiku-20240307`) was retired Apr 20, 2026. */
const CLAUDE_MODEL =
  import.meta.env.EXPO_PUBLIC_ANTHROPIC_MODEL || "claude-haiku-4-5-20251001";

const SCAN_PROMPT = `
You are identifying board game titles from a photo of real physical game boxes
(shelves, stacks on a table at a game night or convention).

Rules:
- Return titles that are clearly readable or can be confidently inferred from partial text.
- Prefer the common English retail title.
- Skip titles that are too obscured to guess.
- If lighting/glare makes identification impossible, return an empty games array and explain in comments.

Return ONLY valid JSON:
{
  "games": [
    {
      "title": "Game Title",
      "confidence": "high|medium|low",
      "notes": "optional"
    }
  ],
  "comments": "optional guidance"
}
`.trim();

function extractText(contentBlocks = []) {
  const textBlock = contentBlocks.find((block) => block.type === "text");
  return textBlock?.text ?? "";
}

function parseJson(text) {
  if (!text) throw new Error("Claude returned an empty response.");
  let cleaned = text.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  }
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (match) cleaned = match[0];
  return JSON.parse(cleaned);
}

/**
 * Identify board game titles in a photo via MeepleUp's callClaude callable.
 * Requires a Firebase Auth session (anonymous is fine).
 */
function friendlyClaudeError(error) {
  const raw =
    error?.message
    || error?.details
    || (typeof error === "string" ? error : "")
    || "Unknown Claude error";
  const text = String(raw);
  if (/model:\s*claude/i.test(text) || /not_found_error/i.test(text)) {
    return `Claude model rejected (${text}). Matcher needs a current Haiku model id (e.g. claude-haiku-4-5-20251001).`;
  }
  if (/unauthenticated/i.test(text)) {
    return "Sign-in required for game recognition. Use Google to log in, or continue without an account.";
  }
  if (/deadline|timeout/i.test(text)) {
    return "Game recognition timed out. Try a smaller/closer photo.";
  }
  return text;
}

export async function titlesFromPhoto({ imageBase64, imageMediaType = "image/jpeg" }) {
  if (!imageBase64) throw new Error("A photo is required to identify games.");
  if (!functions) throw new Error("Firebase Functions are not configured.");
  if (!auth?.currentUser) {
    throw new Error("Sign-in required for game recognition. Use Google to log in, or continue without an account.");
  }

  const call = httpsCallable(functions, "callClaude", { timeout: 120000 });
  let data;
  try {
    ({ data } = await call({
      model: CLAUDE_MODEL,
      max_tokens: 2048,
      temperature: 0,
      system: "Always produce output in strict JSON. Do not use Markdown code blocks.",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: SCAN_PROMPT },
            {
              type: "image",
              source: {
                type: "base64",
                media_type: imageMediaType,
                data: imageBase64,
              },
            },
          ],
        },
      ],
    }));
  } catch (error) {
    throw new Error(friendlyClaudeError(error));
  }

  const rawText = extractText(data?.content);
  const parsed = parseJson(rawText);
  const games = Array.isArray(parsed?.games) ? parsed.games : [];
  return {
    games: games
      .map((g) => ({
        title: String(g.title || "").trim(),
        confidence: g.confidence || "medium",
        notes: g.notes || null,
      }))
      .filter((g) => g.title),
    comments: parsed?.comments || "",
    rawText,
  };
}
