import type { RecapContent } from './recapText';

export type ShareOutcome = 'shared' | 'copied' | 'downloaded' | 'cancelled';

const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';

/** The share sheet when the phone has one, the clipboard otherwise. */
export async function shareText(title: string, text: string): Promise<ShareOutcome> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (error) {
      if (isAbort(error)) return 'cancelled';
    }
  }
  await navigator.clipboard.writeText(text);
  return 'copied';
}

/** An image through the share sheet when files can be shared, a download otherwise. */
export async function shareImage(file: File, title: string): Promise<ShareOutcome> {
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (error) {
      if (isAbort(error)) return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}

// ------------------------------------------------------------------ image

const WIDTH = 1080;
const PAD = 72;
const COLORS = {
  bg: '#0e1116',
  card: '#171b22',
  text: '#f2f4f7',
  muted: '#a3acbb',
  accent: '#ff7a1a',
};
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Lines of `text` that fit in `width` at the current font. */
export function wrapLines(
  measure: (text: string) => number,
  text: string,
  width: number,
): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next) > width) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

interface Block {
  text: string;
  size: number;
  weight: number;
  color: string;
  gapBefore: number;
  bullet?: boolean;
}

/** A portrait PNG of the recap, sized for messaging apps (1080 px wide). */
export async function recapImage(
  content: RecapContent,
  labels: { keyPoints: string; priorities: string; signature: string },
  fileName: string,
): Promise<File> {
  const blocks: Block[] = [
    { text: content.date, size: 34, weight: 500, color: COLORS.muted, gapBefore: 0 },
    { text: content.headline, size: 64, weight: 800, color: COLORS.text, gapBefore: 18 },
  ];
  if (content.verdict) {
    blocks.push({
      text: content.verdict,
      size: 40,
      weight: 600,
      color: COLORS.text,
      gapBefore: 44,
    });
  }
  if (content.points.length) {
    if (content.ai) {
      blocks.push({
        text: labels.keyPoints,
        size: 32,
        weight: 700,
        color: COLORS.accent,
        gapBefore: 48,
      });
    }
    for (const point of content.points) {
      blocks.push({
        text: point,
        size: 36,
        weight: 400,
        color: COLORS.text,
        gapBefore: 18,
        bullet: true,
      });
    }
  }
  if (content.priorities.length) {
    blocks.push({
      text: labels.priorities,
      size: 32,
      weight: 700,
      color: COLORS.accent,
      gapBefore: 48,
    });
    for (const point of content.priorities) {
      blocks.push({
        text: point,
        size: 36,
        weight: 400,
        color: COLORS.text,
        gapBefore: 18,
        bullet: true,
      });
    }
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const font = (b: Block) => `${b.weight} ${b.size}px ${FONT}`;
  const indent = 44;
  // First pass: measure, to size the canvas to the content.
  const laid = blocks.map((b) => {
    ctx.font = font(b);
    const width = WIDTH - PAD * 2 - (b.bullet ? indent : 0);
    return { block: b, lines: wrapLines((s) => ctx.measureText(s).width, b.text, width) };
  });
  const lineHeight = (b: Block) => Math.round(b.size * 1.3);
  const contentHeight = laid.reduce(
    (h, { block, lines }) => h + block.gapBefore + lines.length * lineHeight(block),
    0,
  );
  const height = Math.max(WIDTH, PAD * 2 + contentHeight + 110);
  canvas.width = WIDTH;
  canvas.height = height;

  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, WIDTH, height);
  ctx.fillStyle = COLORS.accent;
  ctx.fillRect(0, 0, WIDTH, 12);
  ctx.textBaseline = 'top';
  let y = PAD;
  for (const { block, lines } of laid) {
    y += block.gapBefore;
    ctx.font = font(block);
    ctx.fillStyle = block.color;
    lines.forEach((line, i) => {
      if (block.bullet && i === 0) {
        ctx.fillStyle = COLORS.accent;
        ctx.fillText('•', PAD, y);
        ctx.fillStyle = block.color;
      }
      ctx.fillText(line, PAD + (block.bullet ? indent : 0), y);
      y += lineHeight(block);
    });
  }
  ctx.font = `600 30px ${FONT}`;
  ctx.fillStyle = COLORS.muted;
  ctx.fillText(labels.signature, PAD, height - PAD - 30);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Image export failed');
  return new File([blob], fileName, { type: 'image/png' });
}
