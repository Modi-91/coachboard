import { ACCEPTED_FILES, JSON_TYPE, planDelivery, type FileSpec } from './plan';

export type DeliveryOutcome = 'shared' | 'downloaded' | 'cancelled';

function download(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Sends a file the way the phone does it best: the system share sheet (Messages, AirDrop,
 * WhatsApp, Mail…) when the browser can share it (a JSON file as .txt if .json is
 * refused), a download otherwise.
 */
export async function deliverFile(
  fileName: string,
  content: string,
  mimeType: string = JSON_TYPE,
): Promise<DeliveryOutcome> {
  const make = (spec: FileSpec) => new File([content], spec.name, { type: spec.type });
  const canShare =
    typeof navigator.canShare === 'function'
      ? (spec: FileSpec) => navigator.canShare({ files: [make(spec)] })
      : null;
  for (const step of planDelivery({ name: fileName, type: mimeType }, canShare)) {
    const file = make(step.file);
    if (step.kind === 'download') {
      download(file);
      return 'downloaded';
    }
    try {
      await navigator.share({ files: [file], title: fileName });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
      // Some browsers refuse a type at the last moment: go on with the next step.
    }
  }
  return 'cancelled';
}

/** Reads a file chosen by the user (input type=file). */
export function pickFile(accept = ACCEPTED_FILES): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true });
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
  });
}
