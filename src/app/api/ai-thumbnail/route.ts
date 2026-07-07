import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Modality } from "@google/genai";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { title, imageBase64, mimeType = "image/jpeg", preacherName } = body;

    if (!title || !imageBase64) {
      return NextResponse.json(
        { error: "title and imageBase64 are required" },
        { status: 400 }
      );
    }

    const apiKey =
      request.headers.get("x-gemini-key") || process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "Gemini API key not set. Go to Settings to add it." },
        { status: 500 }
      );
    }

    const ai = new GoogleGenAI({ apiKey });

    const preacherLine = preacherName
      ? `The preacher's name is "${preacherName}". You MUST include their name as a smaller subtitle positioned DIRECTLY UNDERNEATH the main sermon title text.`
      : "";

    const prompt = `You are a professional YouTube thumbnail designer. 
    
Create a stunning, professional YouTube thumbnail for a church sermon titled: "${title}"

The attached image shows the preacher. Use them as the main subject. 

CRITICAL RULE FOR PREACHER'S FACE:
- Keep their face, body, and clothing EXACTLY as they appear in the original photo. 
- You MUST maintain a 100% photorealistic style for the preacher.
- DO NOT make them look like a painting, 3D render, or AI-generated character. 
- DO NOT hallucinate a different face or heavily manipulate their likeness. 

${preacherLine}

Design requirements:
- 16:9 aspect ratio (1920×1080 pixels)
- The preacher should be positioned on one side of the frame (left or right), occupying about 40-50% of the width
- Add cinematic background elements appropriate to the sermon topic — NO plain solid color backgrounds
- Add large, bold, high-contrast title text: "${title}" in a professional font (like Impact, Bebas Neue, or Oswald) 
- EMPHASIZE the most important 1 or 2 words in the title by making them a striking accent color (like soft gold, vintage yellow, or a contrasting hue) so they pop out from the rest of the text
- The text should be clearly readable on the opposite side from the preacher
- The background aesthetic should be RUSTIC, VINTAGE, and CALM. Use muted, earthy, or warm tones (e.g., warm browns, deep vintage blues, soft sepia, forest greens, or muted slate). Avoid hyper-vibrant, neon, or overly bright neon colors. The scene should feel grounded and contemplative.
- AVOID Catholic or liturgical imagery: NO stained glass windows, NO ornate cathedrals, NO crucifixes, NO rosaries, NO saints, NO gothic church architecture, NO liturgical vestments, NO altarpieces. This is for a modern, non-denominational evangelical church. Use nature scenes, abstract textures, bokeh, light rays, rustic settings, or simple clean backgrounds instead.
- Add subtle, soft lighting effects and depth that match the emotional tone of the title
- Ensure the background and text look premium, but keep the preacher completely photorealistic so it looks like a real photo composite.

Output the complete 1920×1080 thumbnail image with the preacher, background, and text all composited together.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.1-flash-image",
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: mimeType as "image/jpeg" | "image/png" | "image/webp",
                data: imageBase64,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: [Modality.IMAGE, Modality.TEXT],
      },
    });

    const candidates = response.candidates;
    if (!candidates || candidates.length === 0) {
      throw new Error("No response from Gemini image generation");
    }

    const parts = candidates[0]?.content?.parts ?? [];
    let generatedImageBase64: string | null = null;
    let generatedMimeType = "image/png";

    for (const part of parts) {
      if (part.inlineData?.data) {
        generatedImageBase64 = part.inlineData.data;
        generatedMimeType = part.inlineData.mimeType ?? "image/png";
        break;
      }
    }

    if (!generatedImageBase64) {
      // Log text response if any for debugging
      const textPart = parts.find(p => p.text);
      const textMsg = textPart?.text ?? "No image generated";
      throw new Error(`Gemini did not return an image. Response: ${textMsg.slice(0, 200)}`);
    }

    return NextResponse.json({
      imageBase64: generatedImageBase64,
      mimeType: generatedMimeType,
    });
  } catch (err) {
    console.error("AI thumbnail generation error:", err);
    return NextResponse.json(
      {
        error: `AI thumbnail generation failed: ${
          err instanceof Error ? err.message : "Unknown error"
        }`,
      },
      { status: 500 }
    );
  }
}
