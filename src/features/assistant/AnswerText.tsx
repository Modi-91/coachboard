import { Fragment, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/ui/cn';

interface InlineOptions {
  /** Number tokens to flag (no tool result supports them). */
  unsourced: ReadonlySet<string>;
  /** Jersey -> name, to show names next to "#12" when they were not sent to the AI. */
  names: ReadonlyMap<string, string> | null;
  onCite: (ref: number) => void;
}

const INLINE =
  /(\*\*[^*]+\*\*|\[\d+(?:\s*,\s*\d+)*\]|#\d{1,2}(?!\d)|(?<![\p{L}\p{N}_.,])\d+(?:[.,]\d+)?(?![\p{L}\p{N}_]|[.,]\d))/gu;

function Citation({ refs, onCite }: { refs: number[]; onCite: (ref: number) => void }) {
  const { t } = useTranslation();
  return (
    <>
      {refs.map((ref) => (
        <button
          key={ref}
          type="button"
          onClick={() => onCite(ref)}
          title={t('assistant.citation', { ref })}
          aria-label={t('assistant.citation', { ref })}
          className="bg-accent/15 text-accent hover:bg-accent/25 mx-0.5 inline-flex min-w-6 items-center justify-center rounded-md px-1 align-baseline text-xs font-semibold tabular-nums"
        >
          {ref}
        </button>
      ))}
    </>
  );
}

function UnsourcedNumber({ value }: { value: string }) {
  const { t } = useTranslation();
  return (
    <span
      title={t('assistant.unsourced')}
      className="decoration-warning underline decoration-wavy decoration-1 underline-offset-4"
    >
      {value}
    </span>
  );
}

function inline(text: string, options: InlineOptions, keyPrefix = ''): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const token = match[0];
    const index = match.index ?? 0;
    if (index > last) out.push(text.slice(last, index));
    const key = `${keyPrefix}${index}`;
    if (token.startsWith('**')) {
      out.push(<strong key={key}>{inline(token.slice(2, -2), options, `${key}-`)}</strong>);
    } else if (token.startsWith('[')) {
      const refs = token
        .slice(1, -1)
        .split(',')
        .map((n) => Number(n.trim()));
      out.push(<Citation key={key} refs={refs} onCite={options.onCite} />);
    } else if (token.startsWith('#')) {
      const name = options.names?.get(token.slice(1));
      out.push(
        <span key={key} className="font-semibold whitespace-nowrap">
          {token}
          {name ? <span className="text-muted font-normal"> {name}</span> : null}
        </span>,
      );
    } else if (options.unsourced.has(token)) {
      out.push(<UnsourcedNumber key={key} value={token} />);
    } else {
      out.push(token);
    }
    last = index + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Block =
  | { type: 'p'; lines: string[] }
  | { type: 'ul' | 'ol'; items: string[] }
  | { type: 'h'; text: string };

/** Just enough Markdown for the answers (paragraphs, lists, bold, small headings). */
function blocks(text: string): Block[] {
  const result: Block[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const ordered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const heading = /^#{1,4}\s+(.*)$/.exec(line);
    const last = result.at(-1);
    if (!line.trim()) {
      result.push({ type: 'p', lines: [] });
    } else if (heading) {
      result.push({ type: 'h', text: heading[1]! });
    } else if (bullet || ordered) {
      const type = bullet ? 'ul' : 'ol';
      const item = (bullet ?? ordered)![1]!;
      if (last?.type === type) last.items.push(item);
      else result.push({ type, items: [item] });
    } else if (last?.type === 'p') {
      last.lines.push(line);
    } else {
      result.push({ type: 'p', lines: [line] });
    }
  }
  return result.filter((b) => b.type !== 'p' || b.lines.length > 0);
}

export function AnswerText({
  text,
  className,
  ...options
}: InlineOptions & { text: string; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-2.5 leading-relaxed', className)}>
      {blocks(text).map((block, i) => {
        if (block.type === 'h') {
          return (
            <h3 key={i} className="mt-1 font-semibold">
              {inline(block.text, options, `${i}-`)}
            </h3>
          );
        }
        if (block.type === 'p') {
          return (
            <p key={i}>
              {block.lines.map((line, j) => (
                <Fragment key={j}>
                  {j > 0 ? <br /> : null}
                  {inline(line, options, `${i}-${j}-`)}
                </Fragment>
              ))}
            </p>
          );
        }
        const List = block.type;
        return (
          <List
            key={i}
            className={cn(
              'flex flex-col gap-1.5 pl-5',
              List === 'ul' ? 'list-disc' : 'list-decimal',
            )}
          >
            {block.items.map((item, j) => (
              <li key={j}>{inline(item, options, `${i}-${j}-`)}</li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
