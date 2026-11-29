type Props = {
  /** Heading above the comment, from the surface's `proposerComment` key. */
  label: string;
  comment: string | null;
};

/** The proposer's free-text note on an edit request; renders nothing without one. */
export function EditRequestProposerComment({ label, comment }: Props) {
  if (!comment) return null;
  return (
    <div className="rounded bg-muted/40 px-3 py-2 text-sm whitespace-pre-wrap break-words">
      <p className="mb-1 text-xs font-medium text-muted-foreground">{label}</p>
      {comment}
    </div>
  );
}
