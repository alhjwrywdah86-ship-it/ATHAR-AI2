import { AspectRatio, CardTemplate } from '../types';

export interface CardRenderOptions {
  template: CardTemplate;
  aspectRatio: AspectRatio;
  categoryLabel: string;
  title: string;
  bodyText: string;
  sourceReference: string;
  hadithGrade?: string;
  footerText: string;
  fontSizeScale?: number;
}

interface TemplatePalette {
  bgStart: string;
  bgEnd: string;
  borderOuter: string;
  borderInner: string;
  textPrimary: string;
  textMuted: string;
  accent: string;
  patternAlpha: number;
}

const PALETTES: Record<CardTemplate, TemplatePalette> = {
  emerald_classic: {
    bgStart: '#0f3d21',
    bgEnd: '#14532d',
    borderOuter: '#d4a353',
    borderInner: 'rgba(212, 163, 83, 0.35)',
    textPrimary: '#fafaf9',
    textMuted: '#d6e5dc',
    accent: '#eab308',
    patternAlpha: 0.08
  },
  royal_gold: {
    bgStart: '#1c1917',
    bgEnd: '#292524',
    borderOuter: '#c5922b',
    borderInner: 'rgba(217, 168, 62, 0.38)',
    textPrimary: '#fefce8',
    textMuted: '#e7e5e4',
    accent: '#eab308',
    patternAlpha: 0.07
  },
  night_serenity: {
    bgStart: '#0b1726',
    bgEnd: '#132a3e',
    borderOuter: '#7dd3fc',
    borderInner: 'rgba(125, 211, 252, 0.3)',
    textPrimary: '#f8fafc',
    textMuted: '#cbd5e1',
    accent: '#bae6fd',
    patternAlpha: 0.07
  },
  minimal_parchment: {
    bgStart: '#f8f6f0',
    bgEnd: '#efeadd',
    borderOuter: '#14532d',
    borderInner: 'rgba(180, 83, 9, 0.35)',
    textPrimary: '#14532d',
    textMuted: '#475569',
    accent: '#b45309',
    patternAlpha: 0.06
  }
};

export function getDimensions(ratio: AspectRatio): { width: number; height: number } {
  if (ratio === '4:5') return { width: 1080, height: 1350 };
  if (ratio === '9:16') return { width: 1080, height: 1920 };
  return { width: 1080, height: 1080 };
}

function drawEightPointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  strokeStyle: string
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = 1.4;
  for (let r = 0; r < 2; r++) {
    ctx.save();
    ctx.rotate((r * Math.PI) / 4);
    ctx.strokeRect(-size / 2, -size / 2, size, size);
    ctx.restore();
  }
  ctx.restore();
}

function wrapArabicLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let currentLine = words[0];

    for (let i = 1; i < words.length; i++) {
      const candidate = `${currentLine} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
      } else {
        lines.push(currentLine);
        currentLine = words[i];
      }
    }
    lines.push(currentLine);
  }

  return lines;
}

export function renderIslamicCardToCanvas(
  canvas: HTMLCanvasElement,
  options: CardRenderOptions
): string {
  const { width, height } = getDimensions(options.aspectRatio);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const palette = PALETTES[options.template];

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, palette.bgStart);
  grad.addColorStop(1, palette.bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle Islamic geometric star lattice
  ctx.save();
  ctx.globalAlpha = palette.patternAlpha;
  const step = 135;
  for (let y = step / 2; y < height; y += step) {
    for (let x = step / 2; x < width; x += step) {
      drawEightPointStar(ctx, x, y, 56, palette.borderOuter);
    }
  }
  ctx.restore();

  // Outer & inner ornamental frames
  const padOuter = 44;
  const padInner = 64;
  ctx.strokeStyle = palette.borderOuter;
  ctx.lineWidth = 3;
  ctx.strokeRect(padOuter, padOuter, width - padOuter * 2, height - padOuter * 2);

  ctx.strokeStyle = palette.borderInner;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(padInner, padInner, width - padInner * 2, height - padInner * 2);

  // Corner geometric accents
  const cornerOffsets = [
    [padOuter, padOuter],
    [width - padOuter, padOuter],
    [padOuter, height - padOuter],
    [width - padOuter, height - padOuter]
  ];
  for (const [cx, cy] of cornerOffsets) {
    drawEightPointStar(ctx, cx, cy, 24, palette.borderOuter);
  }

  // Category header
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.fillStyle = palette.accent;
  ctx.font = '700 30px "Cairo", "Tajawal", sans-serif';
  ctx.fillText(options.categoryLabel, width / 2, 138);

  // Divider line under category
  ctx.strokeStyle = palette.borderInner;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 140, 165);
  ctx.lineTo(width / 2 + 140, 165);
  ctx.stroke();

  // Main Arabic Body Text
  const scale = options.fontSizeScale ?? 1;
  const maxTextWidth = width - 210;
  let fontSize = Math.round((options.aspectRatio === '9:16' ? 50 : 44) * scale);
  if (options.bodyText.length > 220) fontSize = Math.round(fontSize * 0.82);
  else if (options.bodyText.length > 140) fontSize = Math.round(fontSize * 0.9);

  ctx.fillStyle = palette.textPrimary;
  ctx.font = `600 ${fontSize}px "Noto Naskh Arabic", "Cairo", serif`;
  const lines = wrapArabicLines(ctx, options.bodyText, maxTextWidth);
  const lineHeight = Math.round(fontSize * 1.75);
  const totalTextHeight = lines.length * lineHeight;

  const contentCenterY = height * 0.47;
  let startY = Math.max(250, contentCenterY - totalTextHeight / 2 + fontSize * 0.5);

  for (const line of lines) {
    ctx.fillText(line, width / 2, startY);
    startY += lineHeight;
  }

  // Source Citation
  const sourceY = Math.min(height - 235, Math.max(startY + 40, height * 0.74));
  if (options.sourceReference) {
    ctx.fillStyle = palette.accent;
    ctx.font = '700 28px "Tajawal", "Cairo", sans-serif';
    const refText = options.hadithGrade
      ? `${options.sourceReference} · ${options.hadithGrade}`
      : options.sourceReference;
    ctx.fillText(refText, width / 2, sourceY);
  }

  // Footer divider & dedication note
  const footerDividerY = height - 165;
  ctx.strokeStyle = palette.borderInner;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(140, footerDividerY);
  ctx.lineTo(width - 140, footerDividerY);
  ctx.stroke();

  ctx.fillStyle = palette.textMuted;
  ctx.font = '600 26px "Tajawal", "Cairo", sans-serif';
  ctx.fillText(options.footerText || 'صدقة جارية — أثر طيب | لا ينقطع', width / 2, height - 108);

  return canvas.toDataURL('image/png');
}
