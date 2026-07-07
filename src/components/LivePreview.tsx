"use client";

import { useEffect, useRef } from "react";
import { ThumbnailConfig, GRADIENT_PRESETS, FONT_STYLES } from "@/lib/types";

interface Props {
  config: ThumbnailConfig;
  croppedBase64: string | null;
  bgCutout: boolean;             // true when BG was removed → transparent PNG
  blurredBgBase64: string | null; // blurred JPEG background for the combined mode
  originalCroppedBase64: string | null; // original JPEG before BG removal (unused now, kept for compat)
  logoBase64: string | null;
}

// ── Font loading (module-level cache, loaded once per session) ────────────────
const FONT_CACHE = new Map<string, Promise<void>>();

async function ensureFont(style: string): Promise<void> {
  if (style === "impact") return; // system font
  if (FONT_CACHE.has(style)) return FONT_CACHE.get(style)!;

  const FONT_MAP: Record<string, { family: string; url: string }> = {
    oswald:     { family: "Oswald",      url: "/fonts/Oswald-Bold.ttf"          },
    bebas:      { family: "Bebas Neue",  url: "/fonts/BebasNeue-Regular.ttf"    },
    montserrat: { family: "Montserrat",  url: "/fonts/Montserrat-ExtraBold.ttf" },
    teko:       { family: "Teko",        url: "/fonts/Teko-SemiBold.ttf"        },
  };

  const info = FONT_MAP[style];
  if (!info) return;

  const p = new FontFace(info.family, `url(${info.url})`).load().then(face => {
    document.fonts.add(face);
  });
  FONT_CACHE.set(style, p);
  return p;
}

// ── Canvas dimensions (internal) ──────────────────────────────────────────────
const CW = 1280;
const CH = 720;

function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace("#", "");
  const r = parseInt(h.substring(0, 2), 16);
  const g = parseInt(h.substring(2, 4), 16);
  const b = parseInt(h.substring(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

// ── Word wrap — mirrors compositor's char-count logic exactly ────────────────
function wordWrap(title: string, maxChars: number): string[] {
  const words = title.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const candidate = cur ? cur + " " + w : w;
    if (candidate.length <= maxChars) { cur = candidate; }
    else { if (cur) lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

function autoFitText(title: string, charWidth: number, sizeOverride?: number): { lines: string[]; fs: number } {
  const TEXT_ZONE_PX = 560; // same constant as compositor
  const FONT_SIZES   = [70, 62, 54, 48, 42, 36];
  if (sizeOverride && sizeOverride > 0) {
    const charsPerLine = Math.floor(TEXT_ZONE_PX / (sizeOverride * charWidth));
    return { lines: wordWrap(title, charsPerLine).slice(0, 4), fs: sizeOverride };
  }
  for (const fs of FONT_SIZES) {
    const charsPerLine = Math.floor(TEXT_ZONE_PX / (fs * charWidth));
    const lines = wordWrap(title, charsPerLine);
    if (lines.length <= 4) return { lines, fs };
  }
  const charsPerLine = Math.floor(TEXT_ZONE_PX / (36 * charWidth));
  return { lines: wordWrap(title, charsPerLine).slice(0, 4), fs: 36 };
}

const CINEMATIC_TITLE_SIZES = [88, 78, 68, 60, 52, 44];

function autoFitCinematicTitle(title: string, charWidth: number): { lines: string[]; fs: number } {
  const TEXT_ZONE_PX = 560;
  for (const fs of CINEMATIC_TITLE_SIZES) {
    const charsPerLine = Math.floor(TEXT_ZONE_PX / (fs * charWidth));
    const lines = wordWrap(title, charsPerLine);
    if (lines.length <= 3) return { lines, fs };
  }
  const charsPerLine = Math.floor(TEXT_ZONE_PX / (44 * charWidth));
  return { lines: wordWrap(title, charsPerLine).slice(0, 3), fs: 44 };
}

function fontFamily(style: string): string {
  switch (style) {
    case "oswald":     return "Oswald";
    case "bebas":      return "'Bebas Neue'";
    case "montserrat": return "Montserrat";
    case "teko":       return "Teko";
    default:           return "Impact, Arial Black";
  }
}

// ── Main component ────────────────────────────────────────────────────────────
export default function LivePreview({ config, croppedBase64, bgCutout, blurredBgBase64, originalCroppedBase64, logoBase64 }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Track whether the current draw is still valid (avoid stale image loads)
  const drawIdRef = useRef(0);

  useEffect(() => {
    const id = ++drawIdRef.current;

    async function draw() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // ── Load font first so measureText is accurate ──────────────────────
      const fontStyle = config.fontStyle ?? "impact";
      await ensureFont(fontStyle);
      if (drawIdRef.current !== id) return; // aborted

      // ── Background fill ─────────────────────────────────────────────────
      ctx.clearRect(0, 0, CW, CH);
      ctx.fillStyle = "#111118";
      ctx.fillRect(0, 0, CW, CH);

      // ── 1. Background layer ───────────────────────────────────────────────────
      // • bgCutout + blurredBgBase64: draw blurred JPEG as background (mirrors
      //   the combined Remove+Blur server compositor path)
      // • bgCutout only (plain remove-bg): canvas dark fill IS the background
      // • No cutout: draw the processed JPEG (blur or plain crop)
      const bgSrc = bgCutout
        ? (blurredBgBase64 ?? null)   // blurred bg or nothing (dark fill)
        : croppedBase64;               // normal JPEG (plain crop or blur-only)
      if (bgSrc) {
        await new Promise<void>(res => {
          const img = new Image();
          img.onload  = () => { if (drawIdRef.current === id) ctx.drawImage(img, 0, 0, CW, CH); res(); };
          img.onerror = () => res();
          img.src = `data:image/jpeg;base64,${bgSrc}`;
        });
        if (drawIdRef.current !== id) return;
      }

      // ── 2. Gradient overlay ────────────────────────────────────
      const isRight  = config.layoutSide === "right";
      const isCinematic = config.layoutStyle === "cinematic";
      const preset   = GRADIENT_PRESETS[config.gradientPreset];
      const [c1, c2] = config.gradientColors ?? preset.colors;

      if (isCinematic) {
        // Dark vignette — black fading from text side
        const gx1 = isRight ? 0       : CW;
        const gx2 = isRight ? CW * 0.68 : CW * 0.32;
        const grad = ctx.createLinearGradient(gx1, 0, gx2, 0);
        if (isRight) {
          grad.addColorStop(0.00, "rgba(0,0,0,0.90)");
          grad.addColorStop(0.45, "rgba(0,0,0,0.72)");
          grad.addColorStop(0.68, "rgba(0,0,0,0.22)");
          grad.addColorStop(1.00, "rgba(0,0,0,0.00)");
        } else {
          grad.addColorStop(0.00, "rgba(0,0,0,0.00)");
          grad.addColorStop(0.32, "rgba(0,0,0,0.22)");
          grad.addColorStop(0.55, "rgba(0,0,0,0.72)");
          grad.addColorStop(1.00, "rgba(0,0,0,0.90)");
        }
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, CW, CH);
      } else {
        // Classic colored gradient
        const gx1 = isRight ? 0       : CW;
        const gx2 = isRight ? CW * 0.72 : CW * 0.28;
        const grad = ctx.createLinearGradient(gx1, 0, gx2, 0);
        if (isRight) {
          grad.addColorStop(0.00, hexToRgba(c1, 0.97));
          grad.addColorStop(0.50, hexToRgba(c2, 0.90));
          grad.addColorStop(0.80, hexToRgba(c2, 0.35));
          grad.addColorStop(1.00, hexToRgba(c2, 0.00));
        } else {
          grad.addColorStop(0.00, hexToRgba(c2, 0.00));
          grad.addColorStop(0.20, hexToRgba(c2, 0.35));
          grad.addColorStop(0.50, hexToRgba(c2, 0.90));
          grad.addColorStop(1.00, hexToRgba(c1, 0.97));
        }
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, CW, CH);
        // Subtle global dark veil
        ctx.fillStyle = "rgba(0,0,0,0.10)";
        ctx.fillRect(0, 0, CW, CH);
      }

      // ── 2b. Cutout — transparent PNG stretched to fill full canvas ────────
      // This exactly mirrors the server compositor: sharp resizes the cutout to
      // 1280×720 (fit:fill) then composites it "over" the gradient. Transparent
      // pixels let the gradient show through; opaque pixels (the preacher) win.
      if (croppedBase64 && bgCutout) {
        // ── Soft glow/fade behind the preacher cutout ───────────────────────
        // Draw a radial gradient "halo" centered on the preacher's position
        // so they blend naturally into the background instead of harsh edges.
        const glowCX = isRight ? CW * 0.72 : CW * 0.28;   // center of preacher side
        const glowCY = CH * 0.5;
        const glowR  = Math.max(CW, CH) * 0.45;
        const glowGrad = ctx.createRadialGradient(glowCX, glowCY, 0, glowCX, glowCY, glowR);
        // Use a warm dark tone that blends with most backgrounds
        glowGrad.addColorStop(0.0, "rgba(20, 18, 30, 0.65)");
        glowGrad.addColorStop(0.35, "rgba(20, 18, 30, 0.40)");
        glowGrad.addColorStop(0.7, "rgba(20, 18, 30, 0.10)");
        glowGrad.addColorStop(1.0, "rgba(20, 18, 30, 0.00)");
        ctx.fillStyle = glowGrad;
        ctx.fillRect(0, 0, CW, CH);

        await new Promise<void>(res => {
          const img = new Image();
          img.onload = () => {
            if (drawIdRef.current !== id) return res();
            ctx.drawImage(img, 0, 0, CW, CH); // fill entire canvas — same as sharp fit:fill
            res();
          };
          img.onerror = () => res();
          img.src = `data:image/png;base64,${croppedBase64}`; // PNG to preserve alpha
        });
        if (drawIdRef.current !== id) return;
      }

      // ── 3. Text ─────────────────────────────────────────────────────────────
      const titleX  = isRight ? CW * 0.25 : CW * 0.75;
      const ff      = fontFamily(fontStyle);
      const fontInfo = FONT_STYLES[fontStyle as keyof typeof FONT_STYLES];

      ctx.textAlign    = "center";
      ctx.shadowColor  = "rgba(0,0,0,0.95)";
      ctx.shadowBlur   = 12;
      ctx.shadowOffsetX = 2;
      ctx.shadowOffsetY = 4;

      if (isCinematic) {
        // ── Cinematic: huge title + gold tagline + preacher name at bottom ──
        const { lines: titleLines, fs: titleFs } = autoFitCinematicTitle(config.title, fontInfo.charWidth);
        const titleLh     = titleFs * 1.15;
        const titleBlockH = titleLines.length * titleLh;

        const taglineFs   = 30;
        const taglineLh   = taglineFs * 1.32;
        const taglineText = config.tagline?.trim() || "";
        let taglineLines: string[] = [];
        if (taglineText) {
          const charsPerLine = Math.floor(560 / (taglineFs * fontInfo.charWidth));
          taglineLines = wordWrap(taglineText, charsPerLine).slice(0, 3);
        }
        const taglineBlockH = taglineLines.length > 0 ? taglineLines.length * taglineLh : 0;
        const sepH          = taglineLines.length > 0 ? 26 : 0;
        const totalH        = titleBlockH + sepH + taglineBlockH;
        const startY        = CH * 0.40 - totalH / 2;

        // Main title (white, massive)
        ctx.font      = `900 ${titleFs}px ${ff}`;
        ctx.fillStyle = "white";
        titleLines.forEach((line, i) => {
          ctx.fillText(line, titleX, startY + i * titleLh + titleFs);
        });

        // Gold separator line
        if (taglineLines.length > 0) {
          const lineY = startY + titleBlockH + 10;
          ctx.save();
          ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
          ctx.strokeStyle = "rgba(255,215,80,0.65)";
          ctx.lineWidth   = 2;
          ctx.beginPath();
          ctx.moveTo(titleX - 240, lineY);
          ctx.lineTo(titleX + 240, lineY);
          ctx.stroke();
          ctx.restore();
          ctx.shadowColor = "rgba(0,0,0,0.95)";
          ctx.shadowBlur  = 10;
          ctx.shadowOffsetX = 2;
          ctx.shadowOffsetY = 4;
        }

        // Tagline (gold)
        if (taglineLines.length > 0) {
          const taglineStartY = startY + titleBlockH + sepH;
          ctx.font      = `600 ${taglineFs}px ${ff}`;
          ctx.fillStyle = "rgba(255,215,80,0.95)";
          taglineLines.forEach((line, i) => {
            ctx.fillText(line, titleX, taglineStartY + i * taglineLh + taglineFs);
          });
        }

        // Preacher name at absolute bottom
        if (config.preacherName) {
          ctx.font        = `400 22px ${ff}`;
          ctx.fillStyle   = "rgba(255,255,255,0.75)";
          ctx.shadowBlur  = 6;
          ctx.shadowOffsetX = 1;
          ctx.shadowOffsetY = 2;
          ctx.fillText(config.preacherName, titleX, CH - 28);
        }
      } else {
        // ── Classic: auto-fit title + preacher name below ──
        const { lines, fs } = autoFitText(config.title, fontInfo.charWidth, config.fontSizeOverride);
        const lh     = fs * 1.22;
        const startY = CH * 0.40 - (lines.length * lh) / 2;

        ctx.font      = `900 ${fs}px ${ff}`;
        ctx.fillStyle = "white";
        lines.forEach((line, i) => {
          ctx.fillText(line, titleX, startY + i * lh + fs);
        });

        if (config.preacherName) {
          ctx.font      = `400 30px ${ff}`;
          ctx.fillStyle = "rgba(255,255,255,0.88)";
          ctx.shadowBlur = 6;
          ctx.fillText(config.preacherName, titleX, startY + lines.length * lh + fs + 30);
        }
      }

      // Reset shadow
      ctx.shadowColor   = "transparent";
      ctx.shadowBlur    = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;


      // ── 4. Logo — white-tinted to match server compositor ─────────────────
      if (logoBase64) {
        await new Promise<void>(res => {
          const img = new Image();
          img.onload = () => {
            if (drawIdRef.current !== id) return res();
            const sz  = 160;
            const lx  = isRight ? 44 : CW - sz - 44;
            const ly  = CH - sz - 18;
            const sc  = Math.min(sz / img.width, sz / img.height);
            const dw  = img.width  * sc;
            const dh  = img.height * sc;
            const dx  = lx + (sz - dw) / 2;
            const dy  = ly + (sz - dh) / 2;

            // Draw logo normally first
            ctx.drawImage(img, dx, dy, dw, dh);

            // White-tint: fill white over the logo using source-atop blend
            // so only the opaque pixels of the logo get painted white
            ctx.save();
            ctx.globalCompositeOperation = "source-atop";
            // Clip to logo bounding box so we only paint over the logo area
            ctx.beginPath();
            ctx.rect(dx, dy, dw, dh);
            ctx.clip();
            ctx.fillStyle = "white";
            ctx.fillRect(dx, dy, dw, dh);
            ctx.restore();

            res();
          };
          img.onerror = () => res();
          img.src = `data:image/png;base64,${logoBase64}`;
        });
      }
    }

    draw();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    croppedBase64, bgCutout, blurredBgBase64, originalCroppedBase64, logoBase64,
    config.layoutSide, config.layoutStyle, config.gradientPreset, config.gradientColors,
    config.fontStyle, config.fontSizeOverride,
    config.title, config.tagline, config.preacherName,
  ]);

  return (
    <div style={{ position: "relative", borderRadius: 10, overflow: "hidden", border: "1px solid var(--border)", boxShadow: "0 8px 32px rgba(0,0,0,0.4)" }}>
      {/* Badge */}
      <div style={{ position: "absolute", top: 8, left: 8, background: "rgba(0,0,0,0.65)", backdropFilter: "blur(6px)", borderRadius: 6, padding: "3px 10px", fontSize: "0.7rem", fontWeight: 700, color: "rgba(255,255,255,0.8)", letterSpacing: "0.05em", zIndex: 2 }}>
        LIVE PREVIEW
      </div>
      <canvas
        ref={canvasRef}
        width={CW}
        height={CH}
        style={{ width: "100%", display: "block" }}
      />
    </div>
  );
}
