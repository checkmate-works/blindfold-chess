import type { ReactNode } from 'react';

import Image from 'next/image';

import { HiArrowPath, HiCheck, HiFlag } from 'react-icons/hi2';

/**
 * Drawings beside the early-access page's note on what happens to progress:
 * it syncs across the website and both apps, and it carries over to the
 * public release.
 *
 * Drawn with markup and theme colours rather than shipped as images, so they
 * follow light and dark mode and need no per-locale capture. Both are
 * decorative (`aria-hidden` on the stage): the paragraph above them says the
 * same thing in words. The only text inside them is product names, which
 * read the same in every language, and the two timeline labels, which arrive
 * translated.
 */

const STAGE_CLASSES = 'flex h-40 items-center justify-center rounded-lg bg-muted';

function Stage({ children }: { children: ReactNode }) {
  return (
    <div className={STAGE_CLASSES} aria-hidden="true">
      {children}
    </div>
  );
}

function Phone({ children, highlighted = false }: { children: ReactNode; highlighted?: boolean }) {
  return (
    <div
      className={`flex flex-col rounded-xl border-2 bg-card p-1.5 ${highlighted ? 'border-primary' : 'border-foreground/30'}`}
    >
      {children}
    </div>
  );
}

/**
 * Sync: the same progress on the website, the iPhone app and the
 * Android app, joined by sync marks. The Android phone is the outlined one.
 */
export function SyncIllustration() {
  return (
    <Stage>
      <div className="flex items-end gap-1.5">
        <Device label="Web">
          <div className="rounded-md border-2 border-foreground/30 bg-card p-1.5">
            <div className="w-16">
              <SharedProgress />
            </div>
          </div>
        </Device>
        <SyncMark />
        <Device label="iPhone">
          <Phone>
            <div className="w-9">
              <SharedProgress />
            </div>
          </Phone>
        </Device>
        <SyncMark />
        <Device label="Android">
          <Phone highlighted>
            <div className="w-9">
              <SharedProgress />
            </div>
          </Phone>
        </Device>
      </div>
    </Stage>
  );
}

function Device({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1">
      {children}
      <span className="text-[0.625rem] font-semibold text-muted-foreground">{label}</span>
    </div>
  );
}

/** The same bars on every device: that they match is the point. */
function SharedProgress() {
  return (
    <div className="flex flex-col gap-1 py-1">
      <span className="h-1.5 w-full rounded-full bg-success" />
      <span className="h-1.5 w-2/3 rounded-full bg-success" />
      <span className="h-1.5 w-full rounded-full bg-foreground/15" />
      <span className="h-1.5 w-1/2 rounded-full bg-foreground/15" />
    </div>
  );
}

function SyncMark() {
  return <HiArrowPath className="mb-8 h-4 w-4 shrink-0 text-primary" />;
}

type TimelineProps = {
  /** Label of the point the visitor is at: early access. */
  nowLabel: string;
  /** Label of the public release. */
  releaseLabel: string;
};

/**
 * Continuity: one unbroken line from early access through the
 * public release, with the app at both ends.
 */
export function ContinuityIllustration({ nowLabel, releaseLabel }: TimelineProps) {
  return (
    <Stage>
      <div className="flex w-full items-start px-4">
        <TimelinePoint label={nowLabel} badge={<HiCheck className="h-3 w-3" />} />
        <span className="mt-6 h-1 flex-1 rounded-full bg-primary" />
        <TimelinePoint label={releaseLabel} badge={<HiFlag className="h-3 w-3" />} />
        <span className="mt-6 h-1 w-6 rounded-r-full bg-gradient-to-r from-primary to-transparent" />
      </div>
    </Stage>
  );
}

function TimelinePoint({ label, badge }: { label: string; badge: ReactNode }) {
  return (
    <div className="flex w-20 shrink-0 flex-col items-center gap-2">
      <span className="relative">
        <Image src="/icon-192x192.png" alt="" width={48} height={48} className="rounded-xl" />
        <span className="absolute -right-1.5 -bottom-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-success text-success-foreground">
          {badge}
        </span>
      </span>
      <span className="text-center text-xs leading-tight font-semibold text-foreground">
        {label}
      </span>
    </div>
  );
}
