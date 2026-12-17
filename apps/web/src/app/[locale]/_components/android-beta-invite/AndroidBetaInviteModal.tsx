'use client';

import { type ReactNode, useId, useRef, useState } from 'react';

import Image from 'next/image';
import Link from 'next/link';

import { Button } from '@/app/_components/Button';
import { HiChevronLeft, HiChevronRight } from 'react-icons/hi2';

import { FOCUS_RING_CLASSES } from '@/app/[locale]/_lib/link-classes';

import { Modal } from '../Modal';
import { SLIDE_IMAGE_SIZES } from './preload-android-beta-invite';

/**
 * Everything the modal says, already translated. The `androidBeta` message
 * namespace is server-only, so a Server Component resolves these with
 * `getAndroidBetaInviteCopy` and passes them down; the sitewide client
 * dictionary does not grow for a modal most visitors never see.
 */
export type AndroidBetaInviteCopy = {
  heading: string;
  slides: readonly SlideCopy[];
  carouselLabel: string;
  previous: string;
  next: string;
  cta: string;
  later: string;
  dontShowAgain: string;
};

type SlideCopy = {
  title: string;
  body: string;
  /** A screenshot of the app in the visitor's language. */
  image: { src: string; alt: string; width: number; height: number };
  /** Accessible name of the slide and of its dot ("1 / 2"). */
  position: string;
};

type Props = {
  isOpen: boolean;
  copy: AndroidBetaInviteCopy;
  /** The early-access page, with its locale prefix. */
  href: string;
  /**
   * The visitor closed the modal without following the link ("Not now",
   * Escape, or a tap outside). `dontShowAgain` is the checkbox's state at
   * that moment.
   */
  onDismiss: (dontShowAgain: boolean) => void;
  /** The visitor followed the link to the early-access page. */
  onAccept: () => void;
};

/**
 * Android early-access invitation (Android 版先行登録の案内モーダル):
 * swipeable slides, each a screenshot of the app over a title and a sentence
 * or two, above a link to the early-access page.
 *
 * @description
 * The slides show the app itself, because what the modal has to do is make
 * the app worth a tap. How to join, that progress syncs with the website and
 * the iPhone app, and that it carries over to the public release are all on
 * the page the link opens, and are not repeated here.
 *
 * The link and the two ways out are below the slides and never change, so
 * the visitor can act from any slide and nothing forces them to the last
 * one first.
 *
 * The slides are a native horizontal scroller with scroll snapping rather
 * than a pointer-event carousel: the browser does the swipe, the momentum
 * and the snap, and the arrow buttons and dots only call `scrollTo`. The
 * current slide is read back from the scroll position, so the dots follow a
 * swipe and a button press alike.
 *
 * This component only presents. Who sees it, when, and how "don't show this
 * again" is remembered belong to whatever mounts it, which is told through
 * `onDismiss` and `onAccept`.
 */
export function AndroidBetaInviteModal({ isOpen, copy, href, onDismiss, onAccept }: Props) {
  const headingId = useId();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const [dontShowAgain, setDontShowAgain] = useState(false);

  const lastIndex = copy.slides.length - 1;

  const goTo = (index: number) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    // Smoothness comes from the scroller's `scroll-smooth` class, which
    // `motion-reduce:scroll-auto` turns off; passing `behavior` here would
    // override that preference.
    scroller.scrollTo({ left: index * scroller.clientWidth });
  };

  const handleScroll = () => {
    const scroller = scrollerRef.current;
    if (!scroller || scroller.clientWidth === 0) return;
    setCurrent(Math.round(scroller.scrollLeft / scroller.clientWidth));
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => onDismiss(dontShowAgain)}
      maxWidth="max-w-sm"
      trapFocus
      aria-labelledby={headingId}
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          {/* Decorative: the heading beside it names the app. */}
          <Image
            src="/icon-192x192.png"
            alt=""
            width={28}
            height={28}
            className="h-7 w-7 shrink-0 rounded-md"
          />
          <h2 id={headingId} className="text-sm font-semibold text-muted-foreground">
            {copy.heading}
          </h2>
        </div>

        <div role="group" aria-roledescription="carousel" aria-label={copy.carouselLabel}>
          <div
            ref={scrollerRef}
            onScroll={handleScroll}
            className="flex snap-x snap-mandatory overflow-x-auto scroll-smooth [scrollbar-width:none] motion-reduce:scroll-auto [&::-webkit-scrollbar]:hidden"
          >
            {copy.slides.map((slide, index) => (
              <div
                key={slide.title}
                role="group"
                aria-roledescription="slide"
                aria-label={slide.position}
                className="flex w-full shrink-0 snap-center flex-col gap-3"
              >
                {/* The screenshot inside a drawn phone: the border is the bezel. The first
                    slide's image is what the modal opens on, so it is not lazy-loaded. */}
                <div className="flex justify-center rounded-lg bg-muted py-3">
                  <Image
                    src={slide.image.src}
                    alt={slide.image.alt}
                    width={slide.image.width}
                    height={slide.image.height}
                    sizes={SLIDE_IMAGE_SIZES}
                    loading={index === 0 ? 'eager' : 'lazy'}
                    className="h-64 w-auto rounded-2xl border-4 border-foreground/80"
                  />
                </div>
                <h3 className="text-lg leading-snug font-bold text-foreground">{slide.title}</h3>
                <p className="text-sm text-muted-foreground">{slide.body}</p>
              </div>
            ))}
          </div>

          <div className="mt-2 flex items-center justify-center gap-1">
            <ArrowButton
              label={copy.previous}
              disabled={current === 0}
              onClick={() => goTo(current - 1)}
            >
              <HiChevronLeft className="h-5 w-5" aria-hidden="true" />
            </ArrowButton>
            {copy.slides.map((slide, index) => (
              <button
                key={slide.title}
                type="button"
                aria-label={slide.position}
                aria-current={index === current ? 'true' : undefined}
                onClick={() => goTo(index)}
                className={`flex h-11 w-6 items-center justify-center rounded-full ${FOCUS_RING_CLASSES}`}
              >
                <span
                  className={`h-2 rounded-full transition-all ${index === current ? 'w-5 bg-primary' : 'w-2 bg-foreground/25'}`}
                />
              </button>
            ))}
            <ArrowButton
              label={copy.next}
              disabled={current === lastIndex}
              onClick={() => goTo(current + 1)}
            >
              <HiChevronRight className="h-5 w-5" aria-hidden="true" />
            </ArrowButton>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Link
            href={href}
            prefetch={false}
            onClick={onAccept}
            className={`rounded-md ${FOCUS_RING_CLASSES}`}
          >
            <Button asChild variant="primary" size="lg" fullWidth>
              {copy.cta}
            </Button>
          </Link>
          <Button variant="outline" size="lg" fullWidth onClick={() => onDismiss(dontShowAgain)}>
            {copy.later}
          </Button>
        </div>

        <label className="flex min-h-11 items-center justify-center gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            checked={dontShowAgain}
            onChange={(event) => setDontShowAgain(event.target.checked)}
            className="h-4 w-4 accent-primary"
          />
          {copy.dontShowAgain}
        </label>
      </div>
    </Modal>
  );
}

function ArrowButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30 ${FOCUS_RING_CLASSES}`}
    >
      {children}
    </button>
  );
}
