import { LEARN_RASTER_IMAGES } from "./generated/raster-images";
import { OperaGameDiagram } from "./OperaGameDiagram";
import { diagramKind } from "@blindfold-chess/features/learn-diagrams";
import { LearnDiagram } from "./LearnDiagram";
import { Fragment, useMemo, useState } from "react";
import Ionicons from "@react-native-vector-icons/ionicons";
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
import { useTranslation } from "react-i18next";
import { SvgXml } from "react-native-svg";

import { backendConfig } from "../../auth/supabase-client";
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
  withAlpha,
} from "../../theme";
import { LEARN_IMAGES } from "./generated/images";
import { linkTarget } from "./link-target";
import { parseMarkdown } from "./markdown";
import type { MdBlock, MdInline } from "./markdown";
import { phoneScreenshotSize, remoteImageUri } from "./remote-image";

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
 * the browser (`link-target.ts`). The learn articles' figures are the
 * web's SVGs and screenshots, bundled. An image that is not bundled (an
 * announcement's, written after the app was built) is loaded from the web
 * app, and one titled `phone` is drawn in a phone frame as the web draws it.
 * Shared learning demos are rendered as native controls.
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

/**
 * Draws blocks that are already parsed: an article body the server
 * converted from the editor's document and the app checked
 * (`features/articles/article-blocks.ts`). The same parts as
 * {@link MarkdownView}, so an article reads the same whichever form it is
 * stored in. A first-level heading is kept here: only a Markdown source
 * repeats the title as its first line.
 */
export function MarkdownBlocks({ blocks }: { blocks: readonly MdBlock[] }) {
  return (
    <View style={styles.root}>
      {blocks.map((block, i) => (
        <Block key={i} block={block} />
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
          case "strike":
            return (
              <Text key={i} style={styles.strike}>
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
          default:
            // A kind of node this build does not know: nothing is drawn
            // for it, and the text around it still is.
            return null;
        }
      })}
    </>
  );
}

/**
 * A video or post an editorial article embeds, as a line that opens it on
 * its own site: the app holds no player. It leaves the app, so it carries
 * the external mark.
 */
function EmbedLink({
  provider,
  url,
}: {
  provider: "youtube" | "x";
  url: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => openExternalUrl(url)}
      style={({ pressed }) => [
        styles.embed,
        { borderColor: colors.panelBorder, backgroundColor: colors.card },
        pressed && { backgroundColor: colors.muted },
      ]}
      testID={`article-embed-${provider}`}
    >
      <Ionicons
        name={
          provider === "youtube" ? "logo-youtube" : "chatbox-ellipses-outline"
        }
        size={20}
        color={colors.mutedForeground}
      />
      <Text style={[styles.embedLabel, { color: colors.linkPrimary }]}>
        {provider === "youtube"
          ? t("articles.embed.youtube")
          : t("articles.embed.x")}
      </Text>
      <Ionicons
        name={EXTERNAL_LINK_ICON}
        size={18}
        color={colors.linkPrimary}
      />
    </Pressable>
  );
}

/**
 * Where a member article had an image or an embed. The app shows neither
 * (no content check looks at them), and says so in its place rather than
 * leaving a gap the reader cannot explain.
 */
function OmittedNotice({ kind }: { kind: "image" | "embed" }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View
      style={[styles.omitted, { backgroundColor: colors.muted }]}
      testID={`article-omitted-${kind}`}
    >
      <Ionicons
        name={kind === "image" ? "image-outline" : "film-outline"}
        size={18}
        color={colors.mutedForeground}
      />
      <Text style={[styles.omittedLabel, { color: colors.mutedForeground }]}>
        {kind === "image"
          ? t("articles.omitted.image")
          : t("articles.omitted.embed")}
      </Text>
    </View>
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

/**
 * Where a path such as `/images/…` is loaded from: the web app that served
 * the announcement, which is the production site in a release build and
 * the local dev server in a development build.
 */
const IMAGE_ORIGIN = backendConfig?.apiOrigin ?? WEB_ORIGIN;

/** Width / height an image reports when it has loaded, or null. */
function loadedAspect(source: {
  width?: number;
  height?: number;
}): number | null {
  const { width, height } = source ?? {};
  return width && height && width > 0 && height > 0 ? width / height : null;
}

/**
 * An image loaded from the web: one an announcement names that the app
 * does not bundle. It is fitted into a 16:9 box, as the web's renderer
 * does with every raster image, so the box holds its room before the
 * image arrives. When it cannot be loaded, its alt text stands in.
 */
function RemoteFigure({ uri, alt }: { uri: string; alt: string }) {
  const { colors } = useTheme();
  const width = useContentWidth();
  const [failed, setFailed] = useState(false);
  const imageWidth = Math.min(width - spacing.lg * 2, 420);
  if (failed) {
    return alt ? (
      <Text style={[styles.caption, { color: colors.mutedForeground }]}>
        {alt}
      </Text>
    ) : null;
  }
  return (
    <View style={styles.figure}>
      <Image
        source={{ uri }}
        accessibilityLabel={alt}
        resizeMode="contain"
        onError={() => setFailed(true)}
        style={{ width: imageWidth, height: (imageWidth * 9) / 16 }}
      />
    </View>
  );
}

/** Height of a phone-framed screenshot with the row to itself: the web's `h-64`. */
const PHONE_FRAME_HEIGHT = 256;
const PHONE_BEZEL = 4;
/**
 * Width / height assumed until the image has loaded and reports its own:
 * the app's Android screenshots on the web (540 × 995). The frame then
 * already has close to its final shape, and only its width settles.
 */
const PHONE_DEFAULT_ASPECT = 540 / 995;

/** One screenshot in a drawn phone: the border is the bezel. */
function PhoneScreenshot({
  uri,
  alt,
  maxWidth,
}: {
  uri: string;
  alt: string;
  maxWidth: number;
}) {
  const { colors } = useTheme();
  const [aspect, setAspect] = useState(PHONE_DEFAULT_ASPECT);
  const { width, height } = phoneScreenshotSize(
    aspect,
    maxWidth - PHONE_BEZEL * 2,
    PHONE_FRAME_HEIGHT - PHONE_BEZEL * 2,
  );
  return (
    <View
      style={[
        styles.phoneBezel,
        {
          borderColor: withAlpha(colors.foreground, 0.8),
          backgroundColor: colors.background,
        },
      ]}
    >
      <Image
        source={{ uri }}
        accessibilityLabel={alt}
        resizeMode="cover"
        onLoad={(event) => {
          const loaded = loadedAspect(event.nativeEvent?.source);
          if (loaded) setAspect(loaded);
        }}
        style={{ width, height }}
      />
    </View>
  );
}

/**
 * Screenshots titled `phone`, side by side on a sunken panel: the web's
 * phone frame, which is the Android early-access modal's way of showing a
 * slide. Each takes an equal share of the row and is at most as tall as a
 * single one, so three still fit a narrow phone.
 */
function PhoneScreenshots({
  images,
}: {
  images: { alt: string; src: string }[];
}) {
  const { colors } = useTheme();
  const width = useContentWidth();
  const drawable = images.flatMap(({ alt, src }) => {
    const uri = remoteImageUri(src, IMAGE_ORIGIN);
    return uri ? [{ alt, uri }] : [];
  });
  if (drawable.length === 0) return null;
  const panelWidth = Math.min(width - spacing.lg * 2, 420);
  const share =
    (panelWidth - spacing.md * 2 - spacing.sm * (drawable.length - 1)) /
    drawable.length;
  return (
    <View style={styles.figure}>
      <View
        style={[
          styles.phonePanel,
          { width: panelWidth, backgroundColor: colors.muted },
        ]}
      >
        {drawable.map((image, i) => (
          <PhoneScreenshot key={i} {...image} maxWidth={share} />
        ))}
      </View>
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
    case "phoneImages":
      return <PhoneScreenshots images={block.images} />;
    case "embed":
      return <EmbedLink provider={block.provider} url={block.url} />;
    case "omitted":
      return <OmittedNotice kind={block.kind} />;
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
      if (!xml) {
        const uri = remoteImageUri(block.src, IMAGE_ORIGIN);
        return uri ? <RemoteFigure uri={uri} alt={block.alt} /> : null;
      }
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
    default:
      // A kind of block this build does not know: skipped, so the rest of
      // the article still shows.
      return null;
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
  strike: {
    textDecorationLine: "line-through",
  },
  embed: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
  },
  embedLabel: {
    flex: 1,
    fontSize: fontSize.md,
    fontWeight: fontWeight.medium,
  },
  omitted: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: borderRadius.md,
  },
  omittedLabel: {
    flex: 1,
    fontSize: fontSize.sm,
    lineHeight: 20,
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
  phonePanel: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: borderRadius.md,
  },
  phoneBezel: {
    borderWidth: PHONE_BEZEL,
    borderRadius: 16,
    overflow: "hidden",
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
