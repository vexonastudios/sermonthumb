import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { uploadThumbnail } from "@/lib/youtube";

export const maxDuration = 30;

export async function POST(request: NextRequest) {
  const cookieStore = await cookies();
  const accessToken  = cookieStore.get("yt_access_token")?.value;
  const refreshToken = cookieStore.get("yt_refresh_token")?.value;
  const clientId     = cookieStore.get("yt_client_id")?.value;
  const clientSecret = cookieStore.get("yt_client_secret")?.value;
  const redirectUri  = cookieStore.get("yt_redirect_uri")?.value;
  const creds = { clientId: clientId || "", clientSecret: clientSecret || "", redirectUri: redirectUri || "" };

  if (!accessToken && !refreshToken) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { videoId, thumbnailBase64 } = body;

    if (!videoId || !thumbnailBase64) {
      return NextResponse.json(
        { error: "videoId and thumbnailBase64 are required" },
        { status: 400 }
      );
    }

    const thumbnailBuffer = Buffer.from(thumbnailBase64, "base64");

    await uploadThumbnail(
      accessToken,
      refreshToken,
      videoId,
      thumbnailBuffer,
      "image/jpeg",
      (tokens) => {
        const fs = require("fs");
        const path = require("path");
        const SETTINGS_FILE = process.env.SERMONTHUMB_SETTINGS_PATH || path.join(process.cwd(), ".thumbgen-settings.json");
        try {
          const raw = fs.readFileSync(SETTINGS_FILE, "utf-8");
          const existing = JSON.parse(raw);
          existing.ytAccessToken = tokens.access_token || existing.ytAccessToken;
          existing.ytRefreshToken = tokens.refresh_token || existing.ytRefreshToken;
          existing.ytTokenExpiry = tokens.expiry_date ?? existing.ytTokenExpiry;
          fs.writeFileSync(SETTINGS_FILE, JSON.stringify(existing, null, 2), "utf-8");
        } catch (e) {
          console.warn("[upload] Failed to update settings file on token refresh", e);
        }
      },
      creds
    );

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Upload thumbnail error:", err);
    return NextResponse.json(
      {
        error: `Failed to upload thumbnail: ${
          err instanceof Error ? err.message : "Unknown error"
        }`,
      },
      { status: 500 }
    );
  }
}
