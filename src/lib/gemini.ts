import { GoogleGenerativeAI } from "@google/generative-ai";
import { GeminiAnalysis, ThumbnailDesignSuggestion, GradientPreset, FontStyle, GRADIENT_PRESETS } from "./types";

function getClient(apiKey: string) {
  return new GoogleGenerativeAI(apiKey);
}

export async function analyzePreacherImage(
  imageBase64: string,
  mimeType: "image/jpeg" | "image/png" | "image/webp" = "image/jpeg",
  apiKey?: string
): Promise<GeminiAnalysis> {
  const key = apiKey || process.env.GEMINI_API_KEY || "";
  if (!key) throw new Error("No Gemini API key provided");

  const model = getClient(key).getGenerativeModel({ model: "gemini-2.5-flash" });

  const prompt = `Analyze this image of a preacher/speaker.

Determine which direction the person's face/body is primarily oriented:
- "left"   = facing/looking toward the LEFT side of the image
- "right"  = facing/looking toward the RIGHT side of the image
- "center" = facing directly toward the camera

Respond ONLY with this exact JSON (no other text):
{
  "faceDirection": "left" | "right" | "center",
  "confidence": <number 0-100>,
  "description": "<one sentence>"
}`;

  const result = await model.generateContent([
    prompt,
    { inlineData: { mimeType, data: imageBase64 } },
  ]);

  const text = result.response.text().trim();
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error(`Unexpected Gemini response: ${text.slice(0, 120)}`);

  const parsed = JSON.parse(jsonMatch[0]);
  return {
    faceDirection: parsed.faceDirection || "center",
    confidence:    parsed.confidence    || 50,
    description:   parsed.description   || "",
  };
}

export async function suggestThumbnailDesign(
  sermonTitle: string,
  imageBase64: string,
  mimeType: "image/jpeg" | "image/png" | "image/webp" = "image/jpeg",
  apiKey?: string
): Promise<ThumbnailDesignSuggestion> {
  const key = apiKey || process.env.GEMINI_API_KEY || "";
  if (!key) throw new Error("No Gemini API key provided");

  const model = getClient(key).getGenerativeModel({ model: "gemini-2.5-flash" });

  const gradientOptions = Object.keys(GRADIENT_PRESETS).join(" | ");

  const prompt = `You are a professional YouTube thumbnail designer specializing in church sermons and ministry conferences.

You will be given:
1. A sermon title
2. A photo of the preacher

Your job is to design a YouTube thumbnail for this sermon.

Sermon title: "${sermonTitle}"

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STEP 1 — CHOOSE A LAYOUT STYLE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Choose ONE of two visual styles:

**"classic"** — A bold COLOR GRADIENT covers the text half of the thumbnail. Good for short, punchy, single-concept titles (e.g. "Walking by Faith", "God's Grace").

**"cinematic"** — A dark, dramatic vignette. MASSIVE stacked typography: a huge main title on top, and a golden subtitle/tagline below it. No color gradient. Best for multi-part or descriptive titles (e.g. "The Darkest 6 Hours: What Jesus Really Felt on the Cross"). This style looks like professional conference thumbnails.

RULE: If the sermon title contains a colon, em-dash, or has two logical parts, ALWAYS choose "cinematic". If it is already 1–3 punchy words, choose "classic".

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STEP 2 — SPLIT THE TITLE (cinematic only)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

If you chose "cinematic", split the sermon title into:
- **title**: The SHORT punchy hook — 2–4 words, ALL CAPS, e.g. "THE DARKEST 6 HOURS"
- **tagline**: The longer descriptive part, title case, e.g. "What Jesus Really Felt on the Cross"

If the title has a colon ("X: Y"), use X as the title and Y as the tagline.
If the title has a dash, use the most dramatic/short part as the title.

If you chose "classic", set title to a concise version (remove dates/episode numbers) and set tagline to null.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STEP 3 — OTHER DESIGN DECISIONS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

3. **preacherName** — If the sermon title or context hints at a preacher's name, include it (e.g. "Pastor Jeff Peterson"). Otherwise null.

4. **gradientPreset** (used in classic mode only): ${gradientOptions}
   - ocean: hopeful, calm (teal/cyan)
   - forest: life, growth, communion (deep green/lime)
   - royal: authority, traditional sermon (navy/blue)
   - sunset: passion, urgency, evangelism (orange/amber)
   - crimson: sacrifice, love, atonement (dark red/rose)
   - midnight: mystery, depth, prayer (dark navy/indigo)
   - slate: neutral, contemporary (slate/steel blue)

5. **gradientStyle**: "grungy" (textured, dramatic) or "clean" (smooth, modern)

6. **layoutSide** — Look at which direction the preacher is facing in the photo. Place them on the side they face toward so they appear to look at the title text. "left" or "right".

7. **fontStyle**: impact | oswald | bebas | montserrat | teko
   - impact: bold classic. oswald: modern condensed. bebas: cinematic tall. montserrat: clean geometric. teko: angular editorial.
   For cinematic style, prefer "bebas" or "impact" for maximum drama.

8. **reasoning** — 1–2 sentences explaining your choices.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
OUTPUT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Respond ONLY with this exact JSON (no other text, no markdown):
{
  "layoutStyle": "classic" | "cinematic",
  "title": "<punchy title>",
  "tagline": "<subtitle or null>",
  "preacherName": "<name or null>",
  "gradientPreset": "<preset>",
  "gradientStyle": "grungy" | "clean",
  "layoutSide": "left" | "right",
  "fontStyle": "<font>",
  "reasoning": "<your reasoning>"
}`;

  const result = await model.generateContent([
    prompt,
    { inlineData: { mimeType, data: imageBase64 } },
  ]);

  const text = result.response.text().trim();
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error(`Unexpected Gemini response: ${text.slice(0, 200)}`);

  const parsed = JSON.parse(jsonMatch[0]);

  // Validate and fall back to safe defaults
  const validPresets = Object.keys(GRADIENT_PRESETS) as GradientPreset[];
  const validFonts: FontStyle[] = ["impact", "oswald", "bebas", "montserrat", "teko"];

  const gradientPreset: GradientPreset = validPresets.includes(parsed.gradientPreset)
    ? parsed.gradientPreset
    : "slate";

  const fontStyle: FontStyle = validFonts.includes(parsed.fontStyle)
    ? parsed.fontStyle
    : "bebas";

  const gradientStyle: "grungy" | "clean" =
    parsed.gradientStyle === "clean" ? "clean" : "grungy";

  const layoutSide: "left" | "right" =
    parsed.layoutSide === "left" ? "left" : "right";

  const layoutStyle: "classic" | "cinematic" =
    parsed.layoutStyle === "cinematic" ? "cinematic" : "classic";

  const tagline = (typeof parsed.tagline === "string" && parsed.tagline.trim())
    ? parsed.tagline.trim()
    : undefined;

  return {
    title:          parsed.title         || sermonTitle,
    preacherName:   parsed.preacherName  || undefined,
    gradientPreset,
    gradientColors: GRADIENT_PRESETS[gradientPreset].colors,
    gradientStyle,
    layoutSide,
    layoutStyle,
    tagline,
    fontStyle,
    reasoning:      parsed.reasoning     || "AI design applied.",
  };
}

