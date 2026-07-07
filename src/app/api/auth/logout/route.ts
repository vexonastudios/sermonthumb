import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { promises as fs } from "fs";
import path from "path";

const SETTINGS_FILE = process.env.SERMONTHUMB_SETTINGS_PATH
  || path.join(/*turbopackIgnore: true*/ process.cwd(), ".thumbgen-settings.json");

export async function POST() {
  const cookieStore = await cookies();
  cookieStore.delete("yt_access_token");
  cookieStore.delete("yt_refresh_token");

  // Also wipe the persisted tokens from the settings file
  try {
    const raw = await fs.readFile(SETTINGS_FILE, "utf-8");
    const existing = JSON.parse(raw);
    delete existing.ytAccessToken;
    delete existing.ytRefreshToken;
    delete existing.ytTokenExpiry;
    await fs.writeFile(SETTINGS_FILE, JSON.stringify(existing, null, 2), "utf-8");
  } catch { /* settings file may not exist */ }

  return NextResponse.json({ success: true });
}
