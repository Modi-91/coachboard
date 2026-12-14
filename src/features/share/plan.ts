/**
 * How a file leaves the phone. Chrome on Android only shares a fixed list of extensions
 * (.csv, .txt, .png, .pdf…, but neither .json nor .zip): a CoachBoard file would end up
 * downloaded instead of opening WhatsApp or Messages. So a JSON file is offered as .json
 * first, then as the same content in a .txt file, and is downloaded only if both are
 * refused. The receiving app reads the `format` field, never the extension.
 */
export interface FileSpec {
  name: string;
  type: string;
}

export type DeliveryStep = { kind: 'share'; file: FileSpec } | { kind: 'download'; file: FileSpec };

export const JSON_TYPE = 'application/json';
export const TEXT_TYPE = 'text/plain';
export const CSV_TYPE = 'text/csv';

/** Files the receive dialog accepts. */
export const ACCEPTED_FILES = '.json,.txt,application/json,text/plain';

const asText = (file: FileSpec): FileSpec => ({
  name: file.name.replace(/\.json$/i, '') + '.txt',
  type: TEXT_TYPE,
});

/**
 * The ordered attempts for a file: share it if the browser accepts it, else (JSON only)
 * share it as text, and always end with a download of the original file.
 */
export function planDelivery(
  file: FileSpec,
  canShare: ((file: FileSpec) => boolean) | null,
): DeliveryStep[] {
  const download: DeliveryStep = { kind: 'download', file };
  if (!canShare) return [download];
  if (canShare(file)) return [{ kind: 'share', file }, download];
  if (file.type === JSON_TYPE) {
    const text = asText(file);
    if (canShare(text)) return [{ kind: 'share', file: text }, download];
  }
  return [download];
}
