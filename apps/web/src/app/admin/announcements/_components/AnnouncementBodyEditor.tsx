'use client';

import {
  Component,
  type ReactNode,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { FieldError, fieldErrorProps } from '@/app/_components/FieldError';
import { MarkdownRenderer } from '@/app/_components/MarkdownRenderer';
import { HiBold, HiLink, HiListBullet, HiPhoto } from 'react-icons/hi2';

import {
  type MarkdownEdit,
  applyEdit,
  insertBlock,
  prefixLines,
  wrapSelection,
} from '../_lib/markdown-edits';
import { ImageInsertDialog, type ImageInsertDialogLabels } from './ImageInsertDialog';

export type AnnouncementBodyEditorLabels = ImageInsertDialogLabels & {
  toolbar: string;
  heading: string;
  headingPlaceholder: string;
  bold: string;
  boldPlaceholder: string;
  link: string;
  linkPlaceholder: string;
  list: string;
  listPlaceholder: string;
  image: string;
  write: string;
  livePreview: string;
  previewEmpty: string;
  previewError: string;
};

type Props = {
  /** The textarea's id: where the form scrolls to and focuses on a rejection. */
  id: string;
  value: string;
  onChange: (value: string) => void;
  /** Accessible name of the textarea. */
  label: string;
  placeholder: string;
  error?: string | null;
  labels: AnnouncementBodyEditorLabels;
};

const TOOL_BUTTON_CLASS =
  'flex h-8 min-w-8 items-center justify-center gap-1.5 rounded px-2 text-sm text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * The announcement body field: a Markdown textarea with a toolbar that
 * writes the syntax (heading, bold, link, list, image) and a live preview
 * drawn by the same `MarkdownRenderer` the public page uses.
 *
 * @description
 * The preview is what makes the image syntax safe to use: whether a path is
 * right, and how a phone-framed screenshot or a row of them comes out, shows
 * while typing instead of after saving and opening the publish page.
 *
 * From `lg` up the textarea and the preview sit side by side; below it one
 * of them shows at a time, switched by the Write / Preview pair.
 *
 * A toolbar edit is typed into the textarea (`execCommand('insertText')`)
 * rather than set as a new value, because setting the value of a controlled
 * textarea empties the browser's undo history and Ctrl+Z would no longer
 * take the edit back. Where the browser refuses (the textarea is hidden
 * behind the preview on a narrow screen), the value is set directly.
 */
export function AnnouncementBodyEditor({
  id,
  value,
  onChange,
  label,
  placeholder,
  error,
  labels,
}: Props) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const pendingSelection = useRef<[number, number] | null>(null);
  const [pane, setPane] = useState<'write' | 'preview'>('write');
  const [imageDialogOpen, setImageDialogOpen] = useState(false);
  const previewContent = useDeferredValue(value);

  // Runs after the edited value has been rendered into the textarea, which
  // is when the selection the edit asks for can be set.
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea || !pendingSelection.current) return;
    textarea.setSelectionRange(...pendingSelection.current);
    pendingSelection.current = null;
  }, [value]);

  // Closing the dialog hands focus back to the Image button that opened it.
  // After an insertion the caret belongs behind the new image instead, so
  // focus moves on to the textarea once the dialog is gone.
  const focusTextareaOnClose = useRef(false);
  useEffect(() => {
    if (imageDialogOpen || !focusTextareaOnClose.current) return;
    focusTextareaOnClose.current = false;
    textareaRef.current?.focus();
  }, [imageDialogOpen]);

  const edit = (build: (value: string, start: number, end: number) => MarkdownEdit) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    setPane('write');
    const change = build(textarea.value, textarea.selectionStart, textarea.selectionEnd);
    const before = textarea.value;
    pendingSelection.current = [change.selectionStart, change.selectionEnd];
    textarea.focus();
    textarea.setSelectionRange(change.from, change.to);
    const typed =
      typeof document.execCommand === 'function' &&
      document.execCommand('insertText', false, change.text);
    if (!typed || textarea.value === before) {
      onChange(applyEdit(before, change));
    }
  };

  const paneTabClass = (active: boolean) =>
    `rounded px-3 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
      active
        ? 'bg-accent font-semibold text-accent-foreground'
        : 'font-medium text-muted-foreground hover:bg-secondary hover:text-foreground'
    }`;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 pb-2">
        <div role="toolbar" aria-label={labels.toolbar} className="flex items-center gap-1">
          <button
            type="button"
            aria-label={labels.heading}
            title={labels.heading}
            onClick={() =>
              edit((v, s, e) =>
                prefixLines(v, s, e, { prefix: '## ', placeholder: labels.headingPlaceholder })
              )
            }
            className={`${TOOL_BUTTON_CLASS} font-bold`}
          >
            H
          </button>
          <button
            type="button"
            aria-label={labels.bold}
            title={labels.bold}
            onClick={() =>
              edit((v, s, e) =>
                wrapSelection(v, s, e, {
                  before: '**',
                  after: '**',
                  placeholder: labels.boldPlaceholder,
                })
              )
            }
            className={TOOL_BUTTON_CLASS}
          >
            <HiBold className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={labels.link}
            title={labels.link}
            onClick={() =>
              edit((v, s, e) =>
                wrapSelection(v, s, e, {
                  before: '[',
                  after: '](https://)',
                  placeholder: labels.linkPlaceholder,
                  // Leaves `https://` selected, ready to be pasted over.
                  selectInAfter: [2, 10],
                })
              )
            }
            className={TOOL_BUTTON_CLASS}
          >
            <HiLink className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={labels.list}
            title={labels.list}
            onClick={() =>
              edit((v, s, e) =>
                prefixLines(v, s, e, { prefix: '- ', placeholder: labels.listPlaceholder })
              )
            }
            className={TOOL_BUTTON_CLASS}
          >
            <HiListBullet className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />
          <button
            type="button"
            onClick={() => setImageDialogOpen(true)}
            className={`${TOOL_BUTTON_CLASS} border border-border`}
          >
            <HiPhoto className="h-4 w-4" aria-hidden="true" />
            {labels.image}
          </button>
        </div>

        {/* Below `lg` only one pane fits; from `lg` both show and there is nothing to switch. */}
        <div className="flex items-center gap-1 lg:hidden">
          <button
            type="button"
            aria-pressed={pane === 'write'}
            onClick={() => setPane('write')}
            className={paneTabClass(pane === 'write')}
          >
            {labels.write}
          </button>
          <button
            type="button"
            aria-pressed={pane === 'preview'}
            onClick={() => setPane('preview')}
            className={paneTabClass(pane === 'preview')}
          >
            {labels.livePreview}
          </button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-2">
        <textarea
          ref={textareaRef}
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={label}
          className={`h-full min-h-0 w-full resize-none rounded border bg-card px-3 py-2 font-mono text-sm leading-relaxed text-foreground ${
            error ? 'border-destructive' : 'border-border'
          } ${pane === 'write' ? '' : 'hidden lg:block'}`}
          {...fieldErrorProps(`${id}-error`, error ?? null)}
        />
        <section
          aria-label={labels.livePreview}
          className={`min-h-0 overflow-y-auto rounded border border-border bg-background px-4 py-3 ${
            pane === 'preview' ? '' : 'hidden lg:block'
          }`}
        >
          <p className="mb-3 hidden text-xs font-medium uppercase tracking-wide text-muted-foreground lg:block">
            {labels.livePreview}
          </p>
          {previewContent.trim() === '' ? (
            <p className="text-sm italic text-muted-foreground">{labels.previewEmpty}</p>
          ) : (
            <PreviewErrorBoundary content={previewContent} message={labels.previewError}>
              <article className="prose prose-slate dark:prose-invert max-w-none break-words">
                <MarkdownRenderer content={previewContent} skipFirstH1 />
              </article>
            </PreviewErrorBoundary>
          )}
        </section>
      </div>
      <FieldError id={`${id}-error`} message={error ?? null} />

      <ImageInsertDialog
        isOpen={imageDialogOpen}
        labels={labels}
        onClose={() => setImageDialogOpen(false)}
        onInsert={(markdown) => {
          focusTextareaOnClose.current = true;
          setImageDialogOpen(false);
          edit((v, s, e) => insertBlock(v, s, e, markdown));
        }}
      />
    </div>
  );
}

type BoundaryProps = { content: string; message: string; children: ReactNode };
type BoundaryState = { failure: string | null; failedContent: string | null };

/**
 * Keeps a body the renderer cannot draw from taking the form down with it.
 * `next/image` throws while rendering for a source it does not accept (a
 * path without the leading `/`, a host that is not configured), and a
 * half-typed image is exactly that. The preview shows the reason in place
 * of the body and tries again as soon as the text changes.
 */
class PreviewErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failure: null, failedContent: null };

  static getDerivedStateFromError(error: unknown): Partial<BoundaryState> {
    return { failure: error instanceof Error ? error.message : String(error) };
  }

  static getDerivedStateFromProps(
    props: BoundaryProps,
    state: BoundaryState
  ): Partial<BoundaryState> | null {
    if (state.failure === null) return null;
    // First render after the failure: remember which text failed.
    if (state.failedContent === null) return { failedContent: props.content };
    // The text changed since: draw it again.
    if (state.failedContent !== props.content) return { failure: null, failedContent: null };
    return null;
  }

  render() {
    if (this.state.failure !== null) {
      return (
        <div role="status" className="space-y-1 text-sm">
          <p className="font-medium text-destructive">{this.props.message}</p>
          <p className="break-words font-mono text-xs text-muted-foreground">
            {this.state.failure}
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}
