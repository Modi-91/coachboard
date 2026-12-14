import { deflate, fromBase64Url, inflate, toBase64Url } from './codec';
import { crc32 } from './crc32';

/**
 * Sequence of numbered QR codes. A QR code holds about 3 KB at best, and a dense one is
 * hard to read with a phone, so content is compressed and split into small frames:
 *
 *   CB1:<crc32 of the whole payload>:<index>/<total>:<base64url chunk>
 *
 * Frames can be read in any order. The CRC identifies the sequence (frames of another
 * sequence are ignored) and verifies the reassembled payload before it is imported.
 */
export const QR_PREFIX = 'CB1';
/** Characters of payload per QR code: small enough to scan reliably from a phone screen. */
export const QR_CHUNK = 400;

/**
 * Above this many codes, QR transfer is not offered (a full loop takes over half a minute
 * and one missed code means waiting for the next loop). Measured on the demo data: 1 game
 * is 25 codes, about 20 plays 26, a team without games 3, 5 games 113.
 */
export const QR_MAX_FRAMES = 30;

/** Number of QR codes a content needs, without building them. */
export async function qrFrameCount(json: string, chunk = QR_CHUNK): Promise<number> {
  const packed = await deflate(new TextEncoder().encode(json));
  return Math.max(1, Math.ceil(toBase64Url(packed).length / chunk));
}

export async function encodeQrFrames(json: string, chunk = QR_CHUNK): Promise<string[]> {
  const packed = await deflate(new TextEncoder().encode(json));
  const data = toBase64Url(packed);
  const crc = crc32(packed);
  const total = Math.max(1, Math.ceil(data.length / chunk));
  return Array.from(
    { length: total },
    (_, i) => `${QR_PREFIX}:${crc}:${i + 1}/${total}:${data.slice(i * chunk, (i + 1) * chunk)}`,
  );
}

export interface QrFrame {
  crc: string;
  index: number;
  total: number;
  data: string;
}

const FRAME = /^CB1:([0-9a-f]{8}):(\d{1,4})\/(\d{1,4}):([A-Za-z0-9_-]*)$/;

export function parseQrFrame(text: string): QrFrame | null {
  const match = FRAME.exec(text.trim());
  if (!match) return null;
  const index = Number(match[2]);
  const total = Number(match[3]);
  if (total < 1 || index < 1 || index > total) return null;
  return { crc: match[1]!, index, total, data: match[4]! };
}

export type CollectResult =
  | { status: 'ignored' }
  | { status: 'progress'; received: number; total: number; isNew: boolean }
  | { status: 'complete'; json: string }
  | { status: 'corrupt' };

/**
 * Collects scanned frames. The first valid frame fixes the sequence; frames from another
 * sequence, duplicates and foreign QR codes are ignored.
 */
export class QrCollector {
  private crc: string | null = null;
  private total = 0;
  private readonly parts = new Map<number, string>();

  get received() {
    return this.parts.size;
  }
  get expected() {
    return this.total;
  }
  /** Indexes still missing (1-based), to tell the coach which code to show. */
  missing(): number[] {
    return Array.from({ length: this.total }, (_, i) => i + 1).filter((i) => !this.parts.has(i));
  }

  reset() {
    this.crc = null;
    this.total = 0;
    this.parts.clear();
  }

  async add(text: string): Promise<CollectResult> {
    const frame = parseQrFrame(text);
    if (!frame) return { status: 'ignored' };
    if (this.crc === null) {
      this.crc = frame.crc;
      this.total = frame.total;
    }
    if (frame.crc !== this.crc || frame.total !== this.total) return { status: 'ignored' };
    const isNew = !this.parts.has(frame.index);
    this.parts.set(frame.index, frame.data);
    if (this.parts.size < this.total) {
      return { status: 'progress', received: this.parts.size, total: this.total, isNew };
    }
    const data = Array.from({ length: this.total }, (_, i) => this.parts.get(i + 1)!).join('');
    try {
      const packed = fromBase64Url(data);
      if (crc32(packed) !== this.crc) return { status: 'corrupt' };
      return { status: 'complete', json: new TextDecoder().decode(await inflate(packed)) };
    } catch {
      return { status: 'corrupt' };
    }
  }
}
