import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createYouTubeClient, getYouTubeCreds } from "@/lib/youtube";

export const maxDuration = 30;

export async function POST(request: NextRequest) {
  const cookieStore = await cookies();
  const accessToken  = cookieStore.get("yt_access_token")?.value;
  const refreshToken = cookieStore.get("yt_refresh_token")?.value;
  const clientId     = cookieStore.get("yt_client_id")?.value;
  const clientSecret = cookieStore.get("yt_client_secret")?.value;
  const redirectUri  = cookieStore.get("yt_redirect_uri")?.value;
  const creds = getYouTubeCreds({ "x-yt-client-id": clientId, "x-yt-client-secret": clientSecret, "x-yt-redirect-uri": redirectUri });

  if (!accessToken && !refreshToken) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  try {
    const { videoId, title, description, tags, skipTitle } = await request.json();
    if (!videoId) {
      return NextResponse.json({ error: "videoId is required" }, { status: 400 });
    }

    const youtube = createYouTubeClient(accessToken, refreshToken, (tokens) => {
      if (tokens.access_token) {
        cookieStore.set("yt_access_token", tokens.access_token, {
          httpOnly: true, secure: process.env.NODE_ENV === "production", path: "/",
          maxAge: tokens.expiry_date ? Math.floor((tokens.expiry_date - Date.now()) / 1000) : 3600,
        });
      }
    }, creds);

    // First fetch the current snippet so we can preserve categoryId and other fields
    const current = await youtube.videos.list({ part: ["snippet"], id: [videoId] });
    const snippet = current.data.items?.[0]?.snippet;
    if (!snippet) return NextResponse.json({ error: "Video not found" }, { status: 404 });

    // Prepend the AI description on top of existing content (don't replace church info, links, etc.)
    let finalDescription = snippet.description || "";
    if (description) {
      // Only prepend if the AI text isn't already at the top
      if (!finalDescription.startsWith(description.trim())) {
        finalDescription = description.trim() + "\n\n" + finalDescription;
      }
    }

    // Sanitize and merge tags — YouTube rejects tags with < > and tags over 500 chars
    const sanitizeTag = (t: string) => t.replace(/[<>]/g, '').trim().slice(0, 500);
    const rawMerged = tags && tags.length > 0
      ? [...new Set([...(tags || []), ...(snippet.tags || [])])]
      : snippet.tags || [];
    const cleanTags = rawMerged.map(sanitizeTag).filter((t: string) => t.length > 0);

    await youtube.videos.update({
      part: ["snippet"],
      requestBody: {
        id: videoId,
        snippet: {
          ...snippet,
          title: skipTitle ? snippet.title : (title || snippet.title),
          description: finalDescription,
          tags: cleanTags,
        },
      },
    });

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("[update-metadata] error:", e);
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
