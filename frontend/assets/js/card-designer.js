(function (global) {
  const TEMPLATES = {
    emerald_classic: {
      bg1: '#0f3d21',
      bg2: '#14532d',
      border: '#d4a353',
      text: '#fafaf9',
      muted: '#d6e5dc',
      accent: '#eab308'
    },
    royal_gold: {
      bg1: '#1c1917',
      bg2: '#292524',
      border: '#c5922b',
      text: '#fefce8',
      muted: '#e7e5e4',
      accent: '#eab308'
    },
    night_serenity: {
      bg1: '#0b1726',
      bg2: '#132a3e',
      border: '#7dd3fc',
      text: '#f8fafc',
      muted: '#cbd5e1',
      accent: '#bae6fd'
    },
    minimal_parchment: {
      bg1: '#f8f6f0',
      bg2: '#efeadd',
      border: '#14532d',
      text: '#14532d',
      muted: '#475569',
      accent: '#b45309'
    }
  };

  function wrapLines(ctx, text, maxWidth) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const lines = [];
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = current + ' ' + words[i];
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  function render(canvas, opts) {
    const ratio = opts.aspectRatio || '1:1';
    const width = 1080;
    const height = ratio === '4:5' ? 1350 : ratio === '9:16' ? 1920 : 1080;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const pal = TEMPLATES[opts.template] || TEMPLATES.emerald_classic;

    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, pal.bg1);
    grad.addColorStop(1, pal.bg2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 3;
    ctx.strokeRect(44, 44, width - 88, height - 88);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(64, 64, width - 128, height - 128);

    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.accent;
    ctx.font = '700 30px Cairo, Tajawal, sans-serif';
    ctx.fillText(opts.categoryLabel || 'محتوى إيماني', width / 2, 138);

    const scale = Number(opts.fontScale) || 1;
    const fontSize = Math.round((ratio === '9:16' ? 48 : 42) * scale);
    ctx.fillStyle = pal.text;
    ctx.font = '600 ' + fontSize + 'px "Noto Naskh Arabic", Cairo, serif';
    const lines = wrapLines(ctx, opts.bodyText || '', width - 210);
    const lineHeight = Math.round(fontSize * 1.72);
    let y = Math.max(250, height * 0.45 - (lines.length * lineHeight) / 2);
    for (const line of lines) {
      ctx.fillText(line, width / 2, y);
      y += lineHeight;
    }

    if (opts.sourceReference) {
      ctx.fillStyle = pal.accent;
      ctx.font = '700 28px Tajawal, sans-serif';
      ctx.fillText(opts.sourceReference, width / 2, Math.min(height - 220, y + 48));
    }

    ctx.fillStyle = pal.muted;
    ctx.font = '600 26px Tajawal, sans-serif';
    ctx.fillText(opts.footerText || 'ATHAR AI2 | منصة — أثر', width / 2, height - 105);

    return canvas.toDataURL('image/png');
  }

  global.AtharCardDesigner = { render };
})(window);