import { LEARN_RASTER_IMAGES } from "./generated/raster-images";
import { OperaGameDiagram } from "./OperaGameDiagram";
import { diagramKind } from "@blindfold-chess/features/learn-diagrams";
import { LearnDiagram } from "./LearnDiagram";
import { Fragment, useMemo } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { SvgXml } from "react-native-svg";

import { ExternalTextLink } from "../../components/ExternalLink";
import { CorrectMark, IncorrectMark } from "../../components/ToneMarks";
import { EXTERNAL_LINK_ICON } from "../../components/external-link-icon";
import { useContentWidth, useFontScale } from "../../layout";
import { WEB_ORIGIN, openExternalUrl } from "../../lib/web-pages";
import { openTab } from "../dojo/stage-target";

import {
  useTheme,
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  monoFont,
  touchTarget,
} from "../../theme";
import { LEARN_IMAGES } from "./generated/images";
import { linkTarget } from "./link-target";
import { parseMarkdown } from "./markdown";
import type { MdBlock, MdInline } from "./markdown";

/** Width / height of an SVG from its viewBox, or 1 when it has none. */
function svgAspect(xml: string): number {
  const box = xml
    .match(/viewBox="([\d.\s-]+)"/)?.[1]
    .split(/\s+/)
    .map(Number);
  return box && box[2] > 0 && box[3] > 0 ? box[2] / box[3] : 1;
}

/**
 * Renders a learn article's or an announcement's markdown with native text
 * (see `markdown.ts` for the subset). Links into the app (`/learn/…`,
 * `/practice/…`, `/announcements/…`) navigate inside it; other sites, and
 * the web app's other pages written as a path (`/en/android-beta`), open in
 * the browser (`link-target.ts`). The figures are the web's
 * SVGs, bundled. Shared learning demos are rendered as native controls.
 */
export function MarkdownView({ source }: { source: string }) {
  const blocks = useMemo(() => parseMarkdown(source), [source]);
  return (
    <View style={styles.root}>
      {blocks.map((block, i) => (
        <Block key={i} block={block} first={i === 0} />
      ))}
    </View>
  );
}

function useOpenLink() {
  const router = useRouter();
  return (href: string) => {
    const target = linkTarget(href);
    switch (target.kind) {
      case "tab":
        // The view sits on root-stack screens (an article, an
        // announcement), where a push would stack a second set of tabs;
        // `openTab` pops back to the tabs underneath and switches to it.
        openTab(router, target.path as Href);
        return;
      case "screen":
        router.push(target.path as Href);
        return;
      case "external":
        openExternalUrl(target.url);
        return;
      case "web":
        openExternalUrl(`${WEB_ORIGIN}${target.path}`);
        return;
      case "none":
        return;
    }
  };
}

/** A link that opens the browser, and so carries the external mark. */
function leavesApp(href: string): boolean {
  const { kind } = linkTarget(href);
  return kind === "external" || kind === "web";
}

/**
 * Marks written into running text as an image with no source, the web's
 * `INLINE_MARKS` in `MarkdownRenderer`: they replace ✅ / ❌ emoji.
 */
const INLINE_MARKS: Record<string, typeof CorrectMark> = {
  "icon:correct": CorrectMark,
  "icon:incorrect": IncorrectMark,
};

function Inline({ nodes }: { nodes: MdInline[] }) {
  const { colors } = useTheme();
  const openLink = useOpenLink();
  return (
    <>
      {nodes.map((node, i) => {
        switch (node.type) {
          case "text":
            return <Fragment key={i}>{node.text}</Fragment>;
          case "bold":
            return (
              <Text key={i} style={styles.bold}>
                <Inline nodes={node.children} />
              </Text>
            );
          case "italic":
            return (
              <Text key={i} style={styles.italic}>
                <Inline nodes={node.children} />
              </Text>
            );
          case "image": {
            // A verdict mark written as `![icon:correct]()` (the learn
            // articles' Legal / Illegal Move tables) sits in the line. A view
            // inside text stands on the baseline, which leaves it higher than
            // the words beside it; the shift centres it on them.
            const Mark = INLINE_MARKS[node.alt];
            if (Mark) {
              return <Mark key={i} size={15} style={styles.inlineMark} />;
            }
            // Running text cannot hold a figure; its alt text reads the same
            // (inside a link, as the link's words).
            return <Fragment key={i}>{node.alt}</Fragment>;
          }
          case "code":
            return (
              <Text
                key={i}
                style={[styles.inlineCode, { backgroundColor: colors.muted }]}
              >
                {node.text}
              </Text>
            );
          case "math":
            return (
              <Text key={i} style={styles.math}>
                {node.text}
              </Text>
            );
          case "link":
            // A link that opens the browser leaves the app, so it carries
            // the external mark; a link to one of the app's screens does
            // not, and one the app cannot open reads as its plain words.
            if (linkTarget(node.href).kind === "none") {
              return <Inline key={i} nodes={node.children} />;
            }
            if (leavesApp(node.href)) {
              return (
                <ExternalTextLink
                  key={i}
                  fontSize={fontSize.md}
                  onPress={() => openLink(node.href)}
                >
                  <Inline nodes={node.children} />
                </ExternalTextLink>
              );
            }
            return (
              <Text
                key={i}
                style={[styles.link, { color: colors.linkPrimary }]}
                onPress={() => openLink(node.href)}
                accessibilityRole="link"
              >
                <Inline nodes={node.children} />
              </Text>
            );
        }
      })}
    </>
  );
}

/** The `width` / `height` an SVG declares, or null when it has only a viewBox. */
function svgSize(xml: string): { width: number; height: number } | null {
  const root = xml.match(/<svg\b[^>]*>/)?.[0] ?? "";
  const width = Number(root.match(/\swidth="([\d.]+)"/)?.[1]);
  const height = Number(root.match(/\sheight="([\d.]+)"/)?.[1]);
  return width > 0 && height > 0 ? { width, height } : null;
}

/**
 * An image on a line of its own that is a link: an announcement's store
 * badge. A bundled SVG is drawn at the size it declares (a badge's own
 * size, as the web shows it; figures without one fill the width), and the
 * whole of it is the control: pressed, it changes only the fill behind it,
 * and a link out carries the external mark beside the image, never on it
 * (store badges may not be altered). An image the app does not bundle
 * becomes a text link reading its alt text.
 */
function LinkedImage({
  alt,
  src,
  href,
}: {
  alt: string;
  src: string;
  href: string;
}) {
  const { colors } = useTheme();
  const width = useContentWidth();
  const openLink = useOpenLink();
  const xml = LEARN_IMAGES[src];
  if (!xml) {
    return (
      <Text style={[styles.paragraph, { color: colors.foreground }]}>
        <Inline
          nodes={[
            { type: "link", href, children: [{ type: "text", text: alt }] },
          ]}
        />
      </Text>
    );
  }
  const maxWidth = Math.min(width - spacing.lg * 2, 420);
  const declared = svgSize(xml);
  const imageWidth = Math.min(declared?.width ?? maxWidth, maxWidth);
  const imageHeight = declared
    ? (imageWidth * declared.height) / declared.width
    : imageWidth / svgAspect(xml);
  return (
    <View style={styles.linkedFigure}>
      <Pressable
        onPress={() => openLink(href)}
        accessibilityRole="link"
        accessibilityLabel={alt}
        style={({ pressed }) => [
          styles.linkedImage,
          pressed && { backgroundColor: colors.controlPressed },
        ]}
      >
        <SvgXml xml={xml} width={imageWidth} height={imageHeight} />
        {leavesApp(href) ? (
          <Ionicons
            name={EXTERNAL_LINK_ICON}
            size={fontSize.md}
            color={colors.linkPrimary}
            accessible={false}
            importantForAccessibility="no"
          />
        ) : null}
      </Pressable>
    </View>
  );
}

function Block({ block, first }: { block: MdBlock; first?: boolean }) {
  const { colors } = useTheme();
  const width = useContentWidth();
  const fontScale = useFontScale();
  const body = { color: colors.foreground };

  switch (block.type) {
    case "heading": {
      // The article's own `#` title duplicates the screen title; drop it.
      if (block.level === 1 && first) return null;
      const size = [0, 24, 20, 18, 16, 16, 16][block.level];
      return (
        <Text
          accessibilityRole="header"
          style={[
            styles.heading,
            body,
            {
              fontSize: size,
              marginTop: block.level <= 2 ? spacing.lg : spacing.md,
            },
          ]}
        >
          <Inline nodes={block.inline} />
        </Text>
      );
    }
    case "paragraph":
      return (
        <Text style={[styles.paragraph, body]}>
          <Inline nodes={block.inline} />
        </Text>
      );
    case "list":
      return (
        <View style={styles.list}>
          {block.items.map((item, i) => (
            <View key={i} style={styles.listItem}>
              <Text style={[styles.bullet, { color: colors.mutedForeground }]}>
                {block.ordered ? `${block.start + i}.` : "•"}
              </Text>
              <View style={styles.listBody}>
                <Text style={[styles.paragraph, body]}>
                  <Inline nodes={item.inline} />
                </Text>
                {item.children.map((child, j) => (
                  <Block key={j} block={child} />
                ))}
              </View>
            </View>
          ))}
        </View>
      );
    case "table": {
      // Two-column reference tables fit the article; wide comparisons and
      // enlarged text retain horizontal scrolling rather than cramped cells.
      const columns = block.header.length;
      const tableWidth = Math.max(
        width - spacing.lg * 2,
        (columns <= 2 ? 240 : columns * 120) * fontScale,
      );
      return (
        <ScrollView horizontal showsHorizontalScrollIndicator>
          <View
            style={[
              styles.table,
              { borderColor: colors.panelBorder, width: tableWidth },
            ]}
          >
            {[block.header, ...block.rows].map((row, r) => (
              <View
                key={r}
                style={[
                  styles.tableRow,
                  { borderColor: colors.border },
                  r === 0 && { backgroundColor: colors.muted },
                ]}
              >
                {row.map((cell, c) => (
                  <Text
                    key={c}
                    accessibilityRole={r === 0 ? "header" : undefined}
                    style={[
                      styles.tableCell,
                      body,
                      {
                        width:
                          columns === 2
                            ? tableWidth * (c === 0 ? 0.36 : 0.64)
                            : tableWidth / columns,
                      },
                      r === 0 && styles.bold,
                    ]}
                  >
                    <Inline nodes={cell} />
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
      );
    }
    case "quote":
      return (
        <View style={[styles.quote, { borderLeftColor: colors.primary }]}>
          {block.blocks.map((child, i) => (
            <Block key={i} block={child} />
          ))}
        </View>
      );
    case "rule":
      return <View style={[styles.rule, { backgroundColor: colors.border }]} />;
    case "code":
      return (
        <ScrollView
          horizontal
          style={[styles.codeBlock, { backgroundColor: colors.muted }]}
        >
          <Text style={[styles.codeText, body]}>{block.text}</Text>
        </ScrollView>
      );
    case "math":
      return (
        <Text style={[styles.mathBlock, body]} selectable>
          {block.text}
        </Text>
      );
    case "image": {
      if (block.href) return <LinkedImage {...block} href={block.href} />;
      if (block.alt === "demo:opera-game") return <OperaGameDiagram />;
      const raster = LEARN_RASTER_IMAGES[block.src];
      if (raster)
        return (
          <View style={styles.figure}>
            <Image
              source={raster.source}
              accessibilityLabel={block.alt}
              resizeMode="contain"
              style={{
                width: Math.min(width - spacing.lg * 2, 420),
                height: Math.min(width - spacing.lg * 2, 420) / raster.aspect,
              }}
            />
            <Text style={[styles.caption, { color: colors.mutedForeground }]}>
              {block.alt}
            </Text>
          </View>
        );
      const kind = diagramKind(block.alt.replace(/^demo:learn-/, ""));
      if (block.alt.startsWith("demo:learn-") && kind)
        return <LearnDiagram kind={kind} />;
      if (block.alt === "demo:coordinate-board")
        return <LearnDiagram kind="coordinates" />;
      const xml = LEARN_IMAGES[block.src];
      if (!xml) return null;
      const imageWidth = Math.min(width - spacing.lg * 2, 420);
      return (
        <View style={styles.figure} accessibilityLabel={block.alt}>
          <SvgXml
            xml={xml}
            width={imageWidth}
            height={imageWidth / svgAspect(xml)}
          />
          {block.alt ? (
            <Text style={[styles.caption, { color: colors.mutedForeground }]}>
              {block.alt}
            </Text>
          ) : null}
        </View>
      );
    }
  }
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.sm + 4,
  },
  inlineMark: {
    transform: [{ translateY: 3 }],
  },
  heading: {
    fontWeight: fontWeight.bold,
    lineHeight: 30,
  },
  paragraph: {
    fontSize: fontSize.md,
    lineHeight: 26,
  },
  bold: {
    fontWeight: fontWeight.bold,
  },
  italic: {
    fontStyle: "italic",
  },
  inlineCode: {
    fontFamily: monoFont,
    fontSize: fontSize.sm,
  },
  math: {
    fontStyle: "italic",
  },
  link: {
    textDecorationLine: "underline",
  },
  list: {
    gap: spacing.xs,
  },
  listItem: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  bullet: {
    fontSize: fontSize.md,
    lineHeight: 26,
    minWidth: 16,
  },
  listBody: {
    flex: 1,
    gap: spacing.xs,
  },
  table: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: borderRadius.md,
    overflow: "hidden",
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tableCell: {
    padding: spacing.sm,
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  quote: {
    borderLeftWidth: 3,
    paddingLeft: spacing.md,
    gap: spacing.sm,
  },
  rule: {
    height: StyleSheet.hairlineWidth,
    marginVertical: spacing.md,
  },
  codeBlock: {
    borderRadius: borderRadius.md,
    padding: spacing.md,
  },
  codeText: {
    fontFamily: monoFont,
    fontSize: fontSize.sm,
  },
  mathBlock: {
    fontSize: fontSize.lg,
    fontStyle: "italic",
    textAlign: "center",
    paddingVertical: spacing.sm,
  },
  figure: {
    alignItems: "center",
    gap: spacing.xs,
  },
  linkedFigure: {
    alignItems: "flex-start",
  },
  linkedImage: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
    padding: spacing.xs,
    borderRadius: borderRadius.md,
  },
  caption: {
    fontSize: fontSize.sm,
    textAlign: "center",
  },
});
