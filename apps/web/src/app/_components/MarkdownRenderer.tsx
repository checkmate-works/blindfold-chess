import type { ReactNode } from 'react';

import Image from 'next/image';
import Link from 'next/link';

import 'katex/dist/katex.min.css';
import ReactMarkdown, { type ExtraProps } from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';

import { findAppStoreBadge } from '@/lib/app-download/app-store-badges';
import { IS_LOCAL_SUPABASE } from '@/lib/image-optimization';

import { PageTitle } from '@/app/[locale]/_components/PageTitle';
import { SectionTitle } from '@/app/[locale]/_components/SectionTitle';
import { SubsectionTitle } from '@/app/[locale]/_components/SubsectionTitle';
import { TEXT_LINK_CLASSES } from '@/app/[locale]/_lib/link-classes';

import { MarkdownDemoImage } from './MarkdownDemoImage';
import { CorrectMark, IncorrectMark } from './ToneIcons';

/**
 * Marks written into running text as an image with no source,
 * `![icon:correct]()`, the way `![demo:…]()` places a figure: the learn
 * articles' "Legal / Illegal Move" verdicts. They replace ✅ / ❌ emoji,
 * which the system drew in its own colours. Hidden from screen readers: the
 * words after them say the verdict.
 */
const INLINE_MARKS: Record<string, ReactNode> = {
  'icon:correct': <CorrectMark size={16} className="mr-1 inline align-[-3px]" />,
  'icon:incorrect': <IncorrectMark size={16} className="mr-1 inline align-[-3px]" />,
};

/**
 * The image title that asks for the phone frame:
 * `![alt](/images/android-beta/app-voice-en.webp "phone")`. A tall app
 * screenshot is drawn at its own proportions inside a drawn phone, the way
 * the Android early-access modal shows its slides, instead of being fitted
 * into the 16:9 box every other raster image gets (where it comes out small
 * with empty space on both sides). Two or three such images in one paragraph,
 * on one line or on consecutive lines, stand side by side. An image without
 * the title is drawn exactly as before. The mobile app reads the same mark
 * (`parseMarkdown` in `apps/mobile/src/features/learn/markdown.ts`).
 */
export const PHONE_FRAME_TITLE = 'phone';

/**
 * Heights for one, two, and three or more framed screenshots in a row. They
 * are fixed so the row holds its room before the images load, and shrink
 * with the count so the row still fits a 375px-wide viewport.
 */
const PHONE_FRAME_HEIGHTS = ['h-64', 'h-56 sm:h-64', 'h-40 sm:h-64'];

/**
 * One screenshot inside a drawn phone: the border is the bezel. The file's
 * pixel size is not known here, so the height comes from the class and the
 * width follows the image's own proportions once it has loaded.
 */
function PhoneScreenshot({
  src,
  alt,
  rowCount = 1,
}: {
  src: string;
  alt: string;
  rowCount?: number;
}) {
  const height = PHONE_FRAME_HEIGHTS[Math.min(rowCount, PHONE_FRAME_HEIGHTS.length) - 1];
  const isExternal = src.startsWith('http://') || src.startsWith('https://');
  return (
    <Image
      src={src}
      alt={alt}
      width={0}
      height={0}
      sizes="(max-width: 640px) 45vw, 160px"
      unoptimized={isExternal && IS_LOCAL_SUPABASE}
      className={`${height} inline-block w-auto max-w-full min-w-0 rounded-2xl border-4 border-foreground/80 object-contain`}
    />
  );
}

type HastChild = NonNullable<ExtraProps['node']>['children'][number];

/**
 * The images of a paragraph that holds nothing but phone-framed images
 * (line breaks between them aside), or null for any other paragraph.
 */
function phoneRowImages(children: HastChild[] | undefined): { src: string; alt: string }[] | null {
  const images: { src: string; alt: string }[] = [];
  for (const child of children ?? []) {
    if (child.type === 'text' && child.value.trim() === '') continue;
    if (child.type === 'element' && child.tagName === 'br') continue;
    const src = child.type === 'element' && child.tagName === 'img' ? child.properties.src : null;
    if (
      child.type !== 'element' ||
      typeof src !== 'string' ||
      !src ||
      child.properties.title !== PHONE_FRAME_TITLE
    ) {
      return null;
    }
    images.push({ src, alt: typeof child.properties.alt === 'string' ? child.properties.alt : '' });
  }
  return images.length > 0 ? images : null;
}

type Props = {
  content: string;
  skipFirstH1?: boolean;
};

export function MarkdownRenderer({ content, skipFirstH1 = false }: Props) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[rehypeKatex]}
      components={{
        h1: ({ children, node }) => {
          if (skipFirstH1 && node?.position?.start?.line === 1) {
            return null;
          }
          return <PageTitle>{children}</PageTitle>;
        },
        h2: ({ children }) => (
          <SectionTitle className="mb-4 mt-10 first:mt-0">{children}</SectionTitle>
        ),
        h3: ({ children }) => <SubsectionTitle className="mb-3 mt-8">{children}</SubsectionTitle>,
        p: ({ children, node }) => {
          // Phone-framed screenshots on their own: one panel, side by side.
          const phoneImages = phoneRowImages(node?.children);
          if (phoneImages) {
            return (
              <div className="not-prose my-8 flex items-center justify-center gap-3 rounded-lg bg-muted px-3 py-3">
                {phoneImages.map((image, index) => (
                  <PhoneScreenshot key={index} {...image} rowCount={phoneImages.length} />
                ))}
              </div>
            );
          }
          // Check if paragraph contains only an image (including demo components)
          // This prevents <div> inside <p> hydration errors
          const hasOnlyImage =
            node?.children?.length === 1 &&
            node?.children[0]?.type === 'element' &&
            node?.children[0]?.tagName === 'img';
          if (hasOnlyImage) {
            return <>{children}</>;
          }
          return <p className="text-foreground/90 leading-relaxed mb-6">{children}</p>;
        },
        ul: ({ children }) => <ul className="list-disc ml-6 space-y-2 mb-6">{children}</ul>,
        ol: ({ children }) => <ol className="list-decimal ml-6 space-y-2 mb-6">{children}</ol>,
        li: ({ children }) => (
          <li className="text-foreground/90 pl-2 leading-relaxed">{children}</li>
        ),
        strong: ({ children }) => (
          <strong className="font-semibold text-foreground">{children}</strong>
        ),
        em: ({ children }) => <em className="italic text-foreground/90">{children}</em>,
        a: ({ href, children }) => {
          const isInternalLink = href?.startsWith('/') || href?.startsWith('#');
          if (isInternalLink) {
            return (
              <Link href={href || ''} className={TEXT_LINK_CLASSES}>
                {children}
              </Link>
            );
          }
          return (
            <a href={href} target="_blank" rel="noopener noreferrer" className={TEXT_LINK_CLASSES}>
              {children}
            </a>
          );
        },
        code: ({ children, className }) => {
          const isInline = !className;
          if (isInline) {
            return (
              <code className="bg-secondary px-1.5 py-0.5 rounded text-sm font-mono">
                {children}
              </code>
            );
          }
          return <code className={className}>{children}</code>;
        },
        pre: ({ children }) => (
          <pre className="bg-secondary p-4 rounded-md overflow-x-auto">{children}</pre>
        ),
        blockquote: ({ children }) => (
          <blockquote className="border-l-4 border-border pl-4 py-2 my-6 bg-secondary/50 text-foreground/90 italic">
            {children}
          </blockquote>
        ),
        img: ({ src, alt, title }) => {
          const mark = alt ? INLINE_MARKS[alt] : undefined;
          if (mark) return mark;

          // A phone-framed image that shares its paragraph with text or is a
          // link's content; one that stands alone is drawn by `p` above.
          if (title === PHONE_FRAME_TITLE && typeof src === 'string' && src) {
            return <PhoneScreenshot src={src} alt={alt || ''} />;
          }

          // Handle demo: prefix for interactive ChessBoard demos
          // In markdown ![demo:type](), the demo type is in the alt text
          if (alt?.startsWith('demo:')) {
            return <MarkdownDemoImage alt={alt} />;
          }
          if (!src || typeof src !== 'string') return null;

          // Apple's App Store badge: drawn at a fixed height like the download
          // panel does, inline so `[![…](badge)](store URL)` stays a link of
          // its own size. The SVG frame below is a square sized for diagrams
          // and would stretch the 3:1 badge across the column.
          const badge = findAppStoreBadge(src);
          if (badge) {
            return (
              <Image
                src={badge.src}
                alt={alt || ''}
                width={badge.width}
                height={badge.height}
                unoptimized
                className="inline-block h-12 w-auto align-middle"
              />
            );
          }

          // External images (e.g. Supabase Storage): use unoptimized to skip
          // Next.js Image Optimization which rejects private IPs during local dev.
          const isExternal = src.startsWith('http://') || src.startsWith('https://');
          if (isExternal) {
            return (
              <span className="block relative w-full max-w-2xl mx-auto my-8 aspect-video">
                <Image
                  src={src}
                  alt={alt || ''}
                  fill
                  unoptimized={IS_LOCAL_SUPABASE}
                  className="rounded-md object-contain"
                  sizes="(max-width: 768px) 100vw, 672px"
                />
              </span>
            );
          }

          const isSvg = src.endsWith('.svg');

          // SVG images: use explicit dimensions with fixed container
          if (isSvg) {
            return (
              <span className="block relative w-full max-w-sm mx-auto my-8 aspect-square">
                <Image
                  src={src}
                  alt={alt || ''}
                  fill
                  className="rounded-md object-contain"
                  sizes="(max-width: 640px) 100vw, 384px"
                />
              </span>
            );
          }

          // PNG/JPG images (local/static): use responsive container with fill
          return (
            <span className="block relative w-full max-w-2xl mx-auto my-8 aspect-video">
              <Image
                src={src}
                alt={alt || ''}
                fill
                className="rounded-md object-contain"
                sizes="(max-width: 768px) 100vw, 672px"
              />
            </span>
          );
        },
        table: ({ children }) => (
          <div className="overflow-x-auto my-6">
            <table className="min-w-full border-collapse border border-border">{children}</table>
          </div>
        ),
        thead: ({ children }) => <thead className="bg-secondary">{children}</thead>,
        tbody: ({ children }) => <tbody>{children}</tbody>,
        tr: ({ children }) => <tr className="border-b border-border">{children}</tr>,
        th: ({ children }) => (
          <th className="px-4 py-2 text-left font-medium text-foreground border border-border">
            {children}
          </th>
        ),
        td: ({ children }) => (
          <td className="px-4 py-2 text-foreground/90 border border-border">{children}</td>
        ),
      }}
    >
      {content}
    </ReactMarkdown>
  );
}
