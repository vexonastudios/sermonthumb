import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { promises as fs } from "fs";
import path from "path";

const SETTINGS_FILE = process.env.SERMONTHUMB_SETTINGS_PATH
  || path.join(/*turbopackIgnore: true*/ process.cwd(), ".thumbgen-settings.json");

/**
 * Called on app start from the home page.
 * Reads persisted OAuth tokens from the settings file and restores them into
 * HTTP-only cookies so the user doesn't have to re-authenticate every launch.
 */
export async function POST(request: NextRequest) {
  try {
    const raw = await fs.readFile(SETTINGS_FILE, "utf-8");
    const settings = JSON.parse(raw);

    const accessToken  = settings.ytAccessToken  || "";
    const refreshToken = settings.ytRefreshToken || "";
    const expiry       = settings.ytTokenExpiry  || 0;
    const clientId     = settings.youtubeClientId     || "";
    const clientSecret = settings.youtubeClientSecret || "";
    const redirectUri  = settings.youtubeRedirectUri  || "";

    if (!refreshToken) {
      return NextResponse.json({ restored: false, reason: "no_refresh_token" });
    }

    const cookieStore = await cookies();

    // Restore access token (may be stale — googleapis will auto-refresh via refreshToken)
    if (accessToken) {
      const maxAge = expiry > Date.now()
        ? Math.floor((expiry - Date.now()) / 1000)
        : 3600;
      cookieStore.set("yt_access_token", accessToken, {
        httpOnly: true, secure: process.env.NODE_ENV === "production",
        path: "/", maxAge,
      });
    }

    cookieStore.set("yt_refresh_token", refreshToken, {
      httpOnly: true, secure: process.env.NODE_ENV === "production",
      path: "/", maxAge: 60 * 60 * 24 * 365,
    });

    if (clientId)     cookieStore.set("yt_client_id",     clientId,     { httpOnly: true, maxAge: 60*60*24*365, path: "/" });
    if (clientSecret) cookieStore.set("yt_client_secret", clientSecret, { httpOnly: true, maxAge: 60*60*24*365, path: "/" });
    if (redirectUri)  cookieStore.set("yt_redirect_uri",  redirectUri,  { httpOnly: true, maxAge: 60*60*24*365, path: "/" });

    return NextResponse.json({ restored: true });
  } catch {
    return NextResponse.json({ restored: false, reason: "no_settings_file" });
  }
}
