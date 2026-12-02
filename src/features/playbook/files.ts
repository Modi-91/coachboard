import type { Play } from '@/core/playbook';
import { playRepository } from '@/db/plays';

/** File name safe on every OS: "Horns Flare" → "horns-flare". */
export function slug(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'play'
  );
}

function save(href: string, fileName: string) {
  const link = document.createElement('a');
  link.href = href;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
}

/** Downloads plays as a versioned CoachBoard playbook file (JSON, validated on import). */
export function downloadPlays(plays: Play[], fileName: string) {
  const json = JSON.stringify(playRepository.toFile(plays), null, 2);
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  save(url, fileName);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadDataUrl(dataUrl: string, fileName: string) {
  save(dataUrl, fileName);
}
