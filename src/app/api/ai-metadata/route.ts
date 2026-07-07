import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";

export const maxDuration = 30;

export async function POST(request: NextRequest) {
  const apiKey = request.headers.get("x-gemini-key") || process.env.GEMINI_API_KEY || "";
  if (!apiKey) return NextResponse.json({ error: "Gemini API key not configured" }, { status: 400 });

  try {
    const { title, preacherName } = await request.json();
    if (!title) return NextResponse.json({ error: "title is required" }, { status: 400 });

    const ai = new GoogleGenAI({ apiKey });

    const speakerLine = preacherName ? `Speaker/Preacher: ${preacherName}` : "";

    const prompt = `You are a church media assistant helping write YouTube video metadata for sermon recordings.

Sermon title: "${title}"
${speakerLine}

Based ONLY on the information in the title above, generate the following. Be direct, factual, and grounded. Write like a church secretary, not a marketing person. Do NOT use hype, fluffy language, fake testimonials, or phrases like "life-changing", "incredible", "you won't want to miss this", etc.

Respond with ONLY valid JSON in this exact format:
{
  "suggestedTitle": "Create a YouTube title optimized for click-through rate. Rules: (1) Do NOT start with church activities like 'Lord's Supper', 'Sunday Service', 'Bible Study', 'Wednesday Night'. Focus on the BIBLICAL CONTENT. (2) Use curiosity or a thought-provoking question or statement that makes someone want to click. (3) Keep it under 60 characters if possible. (4) Use power words that evoke emotion: 'hidden', 'surprising', 'most people miss', 'what ____ really means', 'the truth about', etc. (5) NO clickbait — the title must honestly reflect the sermon content. (6) Include the scripture reference if one exists in the original title. Examples of good titles: 'What Most People Miss About the Prodigal Son (Luke 15)', 'The Hidden Meaning of Genesis 1:1', 'Why God Waits — Romans 8 Explained'. Examples of BAD titles: 'YOU WON'T BELIEVE THIS!!', 'This Changed My Life', 'Lord's Supper Service'.",
  "description": "ONE short paragraph (2-4 sentences max). Explain what the scripture passage covers and its main themes. Do NOT add introductions like 'This sermon addresses...' or 'This message explores...'. Do NOT add closing invitations like 'We invite you to watch...'. Just state what the passage is about directly.",
  "tags": ["array", "of", "15", "to", "20", "relevant", "keyword", "tags", "for", "YouTube", "SEO"]
}

Tags should include: sermon topic keywords, scripture book names if identifiable, "sermon", "church", "Bible", "preaching", and the speaker name if provided.`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: { temperature: 0.4, maxOutputTokens: 2048 },
    });

    // Helper: extract JSON from Gemini response (checks all parts, not just the first)
    const extractJson = (resp: typeof response) => {
      const parts = resp.candidates?.[0]?.content?.parts ?? [];
      // Collect all text from all parts (thinking models put thoughts in part[0] and answer in part[1+])
      let allText = "";
      for (const part of parts) {
        if (part.text) allText += part.text + "\n";
      }
      const jsonMatch = allText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        console.error("[ai-metadata] Raw Gemini response text:", allText.slice(0, 500));
        return null;
      }
      return JSON.parse(jsonMatch[0]);
    };

    let parsed = extractJson(response);

    // Retry once if first attempt returned no JSON
    if (!parsed) {
      console.log("[ai-metadata] Retrying...");
      const retry = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: { temperature: 0.5, maxOutputTokens: 2048 },
      });
      parsed = extractJson(retry);
      if (!parsed) throw new Error("Gemini did not return valid JSON after 2 attempts");
    }

    return NextResponse.json({
      suggestedTitle: parsed.suggestedTitle || title,
      description:   parsed.description   || "",
      tags:          Array.isArray(parsed.tags) ? parsed.tags : [],
    });
  } catch (e) {
    console.error("[ai-metadata] error:", e);
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
