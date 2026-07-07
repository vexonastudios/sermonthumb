import { NextRequest, NextResponse } from "next/server";
import { suggestThumbnailDesign } from "@/lib/gemini";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { title, imageBase64, mimeType = "image/jpeg" } = body;

    if (!title || !imageBase64) {
      return NextResponse.json(
        { error: "title and imageBase64 are required" },
        { status: 400 }
      );
    }

    const geminiKey =
      request.headers.get("x-gemini-key") || process.env.GEMINI_API_KEY;

    if (!geminiKey) {
      return NextResponse.json(
        { error: "Gemini API key not set. Go to Settings to add it." },
        { status: 500 }
      );
    }

    const suggestion = await suggestThumbnailDesign(
      title,
      imageBase64,
      mimeType,
      geminiKey
    );

    return NextResponse.json({ suggestion });
  } catch (err) {
    console.error("AI design error:", err);
    return NextResponse.json(
      { error: `AI design failed: ${err instanceof Error ? err.message : "Unknown error"}` },
      { status: 500 }
    );
  }
}
