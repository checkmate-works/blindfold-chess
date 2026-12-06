import type { ReportSnapshot } from '@/lib/moderation/reports/types';

const ATTACHMENT_LABELS: Record<ReportSnapshot['attachments'][number]['kind'], string> = {
  image: 'Image',
  pgn: 'PGN',
  game_embed: 'Embedded game',
  fen: 'FEN',
  video: 'Video',
};

/**
 * A report snapshot in full: title, body, context fields and attachments.
 *
 * Text attachments are shown as stored (an embedded game or video with no
 * source URL is `<provider>:<id>`). An image is shown as its storage path
 * only: the snapshot never holds a copy of an image, so what was reported can
 * be seen only while the image itself still exists (the detail page shows
 * the current images of a post that is still up).
 */
export function ReportSnapshotView({ snapshot }: { snapshot: ReportSnapshot }) {
  const context = Object.entries(snapshot.context ?? {}).filter(([, value]) => value !== null);
  const attachments = snapshot.attachments ?? [];

  return (
    <div className="space-y-2 text-sm">
      {snapshot.title && <p className="font-semibold">{snapshot.title}</p>}
      {snapshot.body ? (
        <p className="whitespace-pre-wrap break-words">{snapshot.body}</p>
      ) : (
        <p className="text-muted-foreground">(no text)</p>
      )}
      {context.length > 0 && (
        <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-xs">
          {context.map(([key, value]) => (
            <div key={key} className="contents">
              <dt className="text-muted-foreground">{key}</dt>
              <dd className="break-all">{String(value)}</dd>
            </div>
          ))}
        </dl>
      )}
      {attachments.length > 0 && (
        <ul className="space-y-1 text-xs">
          {attachments.map((attachment, index) => (
            <li key={index}>
              <span className="text-muted-foreground">{ATTACHMENT_LABELS[attachment.kind]}: </span>
              {attachment.kind === 'image' ? (
                <span className="break-all">stored at {attachment.value ?? '(unknown)'}</span>
              ) : (
                <pre className="inline whitespace-pre-wrap break-all font-mono">
                  {attachment.value ?? '(none)'}
                </pre>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
