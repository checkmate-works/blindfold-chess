'use client';

import { useId, useState } from 'react';

import Image from 'next/image';

import { Button, Input } from '@/app/admin/_components/forms';
import { HiCheck, HiXMark } from 'react-icons/hi2';

import { Modal } from '@/app/[locale]/_components/Modal';

import { ANNOUNCEMENT_IMAGE_LIBRARY, isPhoneShaped } from '../_lib/image-library';
import { type ImageToInsert, buildImageMarkdown } from '../_lib/markdown-edits';

export type ImageInsertDialogLabels = {
  imageDialogTitle: string;
  imageLibrary: string;
  imagePath: string;
  imagePathPlaceholder: string;
  imageAdd: string;
  imageSelected: string;
  imageNoneSelected: string;
  imageAlt: string;
  imageAltPlaceholder: string;
  imageRemove: string;
  imagePhoneFrame: string;
  imagePhoneFrameHint: string;
  imageMarkdown: string;
  imageInsert: string;
  imageCancel: string;
};

type Props = {
  isOpen: boolean;
  labels: ImageInsertDialogLabels;
  /** Receives the Markdown for the chosen images; the dialog is closed by the caller. */
  onInsert: (markdown: string) => void;
  onClose: () => void;
};

/**
 * The announcement editor's image dialog: pick one or more of the site's
 * images by thumbnail (or give a path or URL), write their alt text, and
 * choose whether they are shown in the phone frame. It then hands back the
 * Markdown, so the `![alt](path "phone")` form never has to be remembered
 * or typed.
 *
 * The phone frame is suggested, not imposed: it starts ticked when every
 * chosen image is shaped like a phone screenshot, and stays as the editor
 * set it once they touch the checkbox.
 */
export function ImageInsertDialog({ isOpen, labels, onInsert, onClose }: Props) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={labels.imageDialogTitle} trapFocus>
      {/* The modal unmounts its children when closed, so each opening starts empty. */}
      <DialogBody labels={labels} onInsert={onInsert} onClose={onClose} />
    </Modal>
  );
}

function fileName(src: string): string {
  return src.slice(src.lastIndexOf('/') + 1);
}

/** A path on this site or an https URL; anything else cannot be an image source here. */
function isUsableSource(src: string): boolean {
  return /^\/\S+$/.test(src) || /^https:\/\/\S+$/.test(src);
}

function DialogBody({ labels, onInsert, onClose }: Omit<Props, 'isOpen'>) {
  const pathId = useId();
  const hintId = useId();
  const [selected, setSelected] = useState<ImageToInsert[]>([]);
  const [customPath, setCustomPath] = useState('');
  /** null until the editor touches the checkbox; then their choice. */
  const [phoneFrameChoice, setPhoneFrameChoice] = useState<boolean | null>(null);

  const suggestedPhoneFrame =
    selected.length > 0 &&
    selected.every(({ src }) => {
      const known = ANNOUNCEMENT_IMAGE_LIBRARY.find((image) => image.src === src);
      return known !== undefined && isPhoneShaped(known);
    });
  const phoneFrame = phoneFrameChoice ?? suggestedPhoneFrame;

  const toggle = (src: string) => {
    setSelected((current) =>
      current.some((image) => image.src === src)
        ? current.filter((image) => image.src !== src)
        : [...current, { src, alt: '' }]
    );
  };

  const trimmedPath = customPath.trim();
  const canAddPath =
    isUsableSource(trimmedPath) && !selected.some((image) => image.src === trimmedPath);
  const addPath = () => {
    if (!canAddPath) return;
    setSelected((current) => [...current, { src: trimmedPath, alt: '' }]);
    setCustomPath('');
  };

  const markdown = buildImageMarkdown(selected, phoneFrame);

  return (
    <div className="space-y-4 p-6">
      <section>
        <h3 className="mb-2 text-sm font-medium text-foreground">{labels.imageLibrary}</h3>
        <ul className="grid max-h-52 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-5">
          {ANNOUNCEMENT_IMAGE_LIBRARY.map((image) => {
            const order = selected.findIndex((chosen) => chosen.src === image.src);
            const isSelected = order !== -1;
            return (
              <li key={image.src}>
                <button
                  type="button"
                  aria-pressed={isSelected}
                  title={image.src}
                  onClick={() => toggle(image.src)}
                  className={`relative flex w-full flex-col items-center gap-1 rounded-md border p-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    isSelected
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border bg-card text-muted-foreground hover:border-primary/50'
                  }`}
                >
                  <span className="flex h-20 w-full items-center justify-center">
                    {/* Decorative: the file name under it is the button's name. */}
                    <Image
                      src={image.src}
                      alt=""
                      width={image.width}
                      height={image.height}
                      sizes="96px"
                      className="max-h-20 w-auto max-w-full rounded-sm object-contain"
                    />
                  </span>
                  <span className="w-full truncate">{fileName(image.src)}</span>
                  {isSelected && (
                    <span className="absolute right-1 top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground">
                      {selected.length > 1 ? (
                        order + 1
                      ) : (
                        <HiCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <label htmlFor={pathId} className="mb-2 block text-sm font-medium text-foreground">
          {labels.imagePath}
        </label>
        <div className="flex gap-2">
          <Input
            id={pathId}
            type="text"
            value={customPath}
            onChange={(e) => setCustomPath(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addPath();
              }
            }}
            placeholder={labels.imagePathPlaceholder}
            className="flex-1"
          />
          <Button variant="outline" onClick={addPath} disabled={!canAddPath}>
            {labels.imageAdd}
          </Button>
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-medium text-foreground">{labels.imageSelected}</h3>
        {selected.length === 0 ? (
          <p className="text-sm text-muted-foreground">{labels.imageNoneSelected}</p>
        ) : (
          <ul className="space-y-2">
            {selected.map((image, index) => (
              <li key={image.src} className="flex items-center gap-2">
                <span
                  className="w-40 shrink-0 truncate text-xs text-muted-foreground"
                  title={image.src}
                >
                  {index + 1}. {fileName(image.src)}
                </span>
                <Input
                  type="text"
                  value={image.alt}
                  onChange={(e) =>
                    setSelected((current) =>
                      current.map((entry) =>
                        entry.src === image.src ? { ...entry, alt: e.target.value } : entry
                      )
                    )
                  }
                  aria-label={`${labels.imageAlt}: ${fileName(image.src)}`}
                  placeholder={labels.imageAltPlaceholder}
                  className="flex-1"
                />
                <button
                  type="button"
                  aria-label={`${labels.imageRemove}: ${fileName(image.src)}`}
                  onClick={() => toggle(image.src)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <HiXMark className="h-5 w-5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            checked={phoneFrame}
            onChange={(e) => setPhoneFrameChoice(e.target.checked)}
            aria-describedby={hintId}
            className="rounded border-border"
          />
          {labels.imagePhoneFrame}
        </label>
        <p id={hintId} className="mt-1 text-xs text-muted-foreground">
          {labels.imagePhoneFrameHint}
        </p>
      </section>

      {selected.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-medium text-foreground">{labels.imageMarkdown}</h3>
          <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-md bg-secondary p-3 font-mono text-xs text-foreground">
            {markdown}
          </pre>
        </section>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          {labels.imageCancel}
        </Button>
        <Button onClick={() => onInsert(markdown)} disabled={selected.length === 0}>
          {labels.imageInsert}
        </Button>
      </div>
    </div>
  );
}
