"use client";

import { useState, useCallback } from "react";
import { buildApiHeadersAsync } from "@/lib/settings";

interface Props {
  videoId: string;
  title: string;
  preacherName?: string;
  onTitleChange?: (title: string) => void;
}

interface MetadataResult {
  suggestedTitle: string;
  description: string;
  tags: string[];
}

export default function AiMetadataPanel({ videoId, title, preacherName, onTitleChange }: Props) {
  const [generating, setGenerating]   = useState(false);
  const [saving, setSaving]           = useState(false);
  const [result, setResult]           = useState<MetadataResult | null>(null);
  const [error, setError]             = useState<string | null>(null);
  const [saved, setSaved]             = useState(false);
  const [skipTitle, setSkipTitle]     = useState(false);

  const handleGenerate = useCallback(async (descOnly = false) => {
    setGenerating(true); setError(null); setSaved(false); setResult(null); setSkipTitle(descOnly);
    try {
      const hdrs = await buildApiHeadersAsync();
      const res = await fetch("/api/ai-metadata", {
        method: "POST",
        headers: hdrs,
        body: JSON.stringify({ title, preacherName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Metadata generation failed");
      setResult(data);
      // Sync the generated title back to the main config (only if not desc-only mode)
      if (!descOnly && data.suggestedTitle && onTitleChange) onTitleChange(data.suggestedTitle);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to generate metadata");
    } finally {
      setGenerating(false);
    }
  }, [title, preacherName, onTitleChange]);

  const handleSave = useCallback(async () => {
    if (!result) return;
    setSaving(true); setError(null);
    try {
      const hdrs = await buildApiHeadersAsync();
      // Append speaker name to YouTube title (e.g. "Title - Craig Mussulman")
      // but keep the UI title clean so it doesn't affect the thumbnail
      let youtubeTitle = result.suggestedTitle;
      if (preacherName && !youtubeTitle.includes(preacherName)) {
        youtubeTitle = `${youtubeTitle} - ${preacherName}`;
      }
      const res = await fetch("/api/update-metadata", {
        method: "POST",
        headers: hdrs,
        body: JSON.stringify({
          videoId,
          title: youtubeTitle,
          description: result.description,
          tags: result.tags,
          skipTitle,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save to YouTube");
    } finally {
      setSaving(false);
    }
  }, [result, videoId]);

  return (
    <div style={{
      background: "linear-gradient(135deg, rgba(245,158,11,0.08), rgba(217,119,6,0.10))",
      border: "1px solid rgba(245,158,11,0.35)",
      borderRadius: 12,
      padding: "14px 16px",
      display: "flex",
      flexDirection: "column",
      gap: 10,
    }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <p style={{ fontWeight: 800, fontSize: "0.9rem", color: "#fcd34d", margin: 0 }}>✍️ AI Metadata</p>
          <p style={{ fontSize: "0.75rem", color: "var(--text-muted)", margin: "3px 0 0", lineHeight: 1.4 }}>
            Generate a title, description &amp; tags from the sermon title — then push to YouTube.
          </p>
        </div>
        {result && (
          <button
            onClick={() => { setResult(null); setSaved(false); setError(null); }}
            style={{ background: "transparent", border: "1px solid rgba(255,255,255,0.15)", borderRadius: 7, padding: "4px 10px", color: "var(--text-muted)", fontSize: "0.72rem", cursor: "pointer", whiteSpace: "nowrap" }}
          >
            ↩ Clear
          </button>
        )}
      </div>

      {/* Generate buttons */}
      <div style={{ display: "flex", gap: 8 }}>
        <button
          id="ai-metadata-generate-btn"
          onClick={() => handleGenerate(false)}
          disabled={generating || !title}
          style={{
            flex: 1,
            padding: "11px 16px",
            background: generating ? "rgba(245,158,11,0.2)" : "linear-gradient(135deg,#d97706,#f59e0b)",
            border: "none",
            borderRadius: 9,
            color: "white",
            fontWeight: 800,
            fontSize: "0.82rem",
            cursor: generating || !title ? "not-allowed" : "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            opacity: !title ? 0.5 : 1,
          }}
        >
          {generating && !skipTitle
            ? <><div className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} /> Generating…</>
            : result && !skipTitle ? "🔄 Regenerate All" : "✍️ Title, Desc & Tags"}
        </button>
        <button
          id="ai-metadata-desc-only-btn"
          onClick={() => handleGenerate(true)}
          disabled={generating || !title}
          style={{
            flex: 1,
            padding: "11px 16px",
            background: generating ? "rgba(245,158,11,0.2)" : "linear-gradient(135deg, rgba(245,158,11,0.25), rgba(217,119,6,0.35))",
            border: "1px solid rgba(245,158,11,0.4)",
            borderRadius: 9,
            color: "#fcd34d",
            fontWeight: 800,
            fontSize: "0.82rem",
            cursor: generating || !title ? "not-allowed" : "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            opacity: !title ? 0.5 : 1,
          }}
        >
          {generating && skipTitle
            ? <><div className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} /> Generating…</>
            : result && skipTitle ? "🔄 Regenerate" : "📝 Desc & Tags Only"}
        </button>
      </div>

      {/* Error */}
      {error && (
        <div style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 8, padding: "8px 12px", color: "#fc8181", fontSize: "0.8rem" }}>
          ⚠️ {error}
        </div>
      )}

      {/* Results */}
      {result && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {/* Title (hidden in desc-only mode) */}
          {!skipTitle && (
            <div>
              <label style={{ fontSize: "0.7rem", fontWeight: 700, color: "#fcd34d", textTransform: "uppercase", letterSpacing: "0.05em", display: "block", marginBottom: 4 }}>Title</label>
              <textarea
                value={result.suggestedTitle}
                onChange={e => {
                  setResult(r => r ? { ...r, suggestedTitle: e.target.value } : r);
                  if (onTitleChange) onTitleChange(e.target.value);
                }}
                rows={2}
                style={{ width: "100%", background: "rgba(0,0,0,0.25)", border: "1px solid rgba(245,158,11,0.3)", borderRadius: 8, padding: "8px 10px", color: "var(--text-primary)", fontSize: "0.82rem", resize: "vertical", outline: "none", boxSizing: "border-box", lineHeight: 1.5 }}
              />
            </div>
          )}

          {/* Description */}
          <div>
            <label style={{ fontSize: "0.7rem", fontWeight: 700, color: "#fcd34d", textTransform: "uppercase", letterSpacing: "0.05em", display: "block", marginBottom: 4 }}>Description</label>
            <textarea
              value={result.description}
              onChange={e => setResult(r => r ? { ...r, description: e.target.value } : r)}
              rows={7}
              style={{ width: "100%", background: "rgba(0,0,0,0.25)", border: "1px solid rgba(245,158,11,0.3)", borderRadius: 8, padding: "8px 10px", color: "var(--text-primary)", fontSize: "0.8rem", resize: "vertical", outline: "none", boxSizing: "border-box", lineHeight: 1.6 }}
            />
          </div>

          {/* Tags */}
          <div>
            <label style={{ fontSize: "0.7rem", fontWeight: 700, color: "#fcd34d", textTransform: "uppercase", letterSpacing: "0.05em", display: "block", marginBottom: 4 }}>Tags ({result.tags.length})</label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
              {result.tags.map((tag, i) => (
                <span
                  key={i}
                  style={{ background: "rgba(245,158,11,0.15)", border: "1px solid rgba(245,158,11,0.3)", borderRadius: 20, padding: "3px 10px", fontSize: "0.72rem", color: "#fcd34d", display: "flex", alignItems: "center", gap: 5 }}
                >
                  {tag}
                  <button
                    onClick={() => setResult(r => r ? { ...r, tags: r.tags.filter((_, j) => j !== i) } : r)}
                    style={{ background: "none", border: "none", color: "#fcd34d", cursor: "pointer", fontSize: "0.75rem", padding: 0, lineHeight: 1, opacity: 0.7 }}
                  >×</button>
                </span>
              ))}
            </div>
          </div>

          {/* Save button */}
          <button
            id="ai-metadata-save-btn"
            onClick={handleSave}
            disabled={saving || saved}
            style={{
              padding: "11px 16px",
              background: saved
                ? "rgba(16,185,129,0.2)"
                : saving ? "rgba(245,158,11,0.2)" : "linear-gradient(135deg,#d97706,#f59e0b)",
              border: saved ? "1px solid rgba(16,185,129,0.5)" : "none",
              borderRadius: 9,
              color: saved ? "#6ee7b7" : "white",
              fontWeight: 800,
              fontSize: "0.9rem",
              cursor: saving || saved ? "default" : "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            {saving
              ? <><div className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} /> Saving to YouTube…</>
              : saved ? "✓ Saved to YouTube!" : "📤 Save Title, Description & Tags to YouTube"}
          </button>
        </div>
      )}
    </div>
  );
}
