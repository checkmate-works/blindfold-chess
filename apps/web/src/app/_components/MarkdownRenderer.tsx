import type { ReactNode } from 'react';

import Image from 'next/image';
import Link from 'next/link';

import 'katex/dist/katex.min.css';
import ReactMarkdown from 'react-markdown';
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
        img: ({ src, alt }) => {
          const mark = alt ? INLINE_MARKS[alt] : undefined;
          if (mark) return mark;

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
