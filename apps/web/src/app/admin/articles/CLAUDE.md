# Article Management (記事管理)

Admin CRUD for the articles published on the public `/articles` pages.

## Content format (`content_format`)

The `articles` table has a `content_format` column (`varchar(20)`, default `'markdown'`) that determines how the article body is stored and rendered:

| Format        | `content` column                     | `content_json` column | Admin editor support | Public renderer    |
| ------------- | ------------------------------------ | --------------------- | -------------------- | ------------------ |
| `markdown`    | Markdown source (primary body)       | `NULL`                | **Not supported**    | `MarkdownRenderer` |
| `tiptap_json` | Plain-text fallback (for search/SEO) | Tiptap JSON document  | Supported            | `TiptapRenderer`   |

- The admin editor (`ArticleForm`) always sets `contentFormat: 'tiptap_json'` in `buildFormData()`. There is no UI toggle for format selection.
- When a `markdown` article is loaded for editing, `contentJson` is `null`, so the Tiptap editor starts empty — the original Markdown content is **not** converted to Tiptap JSON.
- The public article detail page branches on `contentFormat`: `tiptap_json` articles use `TiptapRenderer`; all others fall back to `MarkdownRenderer`.

## Rich editor (Tiptap)

The admin editor uses Tiptap (`@tiptap/react`) with these extensions (configured in `_components/tiptap-extensions.ts`):

| Extension      | Node/Mark name | Features                                                                 |
| -------------- | -------------- | ------------------------------------------------------------------------ |
| StarterKit     | (multiple)     | Paragraph, heading (h2/h3), bold, italic, strike, code, lists, etc.      |
| Link           | `link`         | Inline hyperlinks. Click disabled in editor; opens in new tab on render. |
| Placeholder    | —              | Ghost placeholder text when editor is empty.                             |
| ResizableImage | `image`        | Extended Image with `size` (large/small) + `align` (left/center/right).  |
| Youtube        | `youtube`      | YouTube embed with privacy-enhanced URLs (`youtube-nocookie.com`).       |
| XEmbed         | `twitterEmbed` | X (formerly Twitter) embed. Name kept as `twitterEmbed` for compat.      |

Editor UI components: `BubbleToolbar` (floating toolbar on text selection), `PlusMenu` (floating "+" on empty paragraphs for inserting blocks), `ImageNodeView` (size/align toggle), `YoutubeNodeView` / `XEmbedNodeView` (embed previews).

Image upload flow (`useImageUpload`):

1. Image selected via PlusMenu, drag-and-drop, or paste.
2. A 1x1 transparent GIF placeholder is inserted at cursor position.
3. File is POSTed to `/api/admin/articles/[id]/images` (multipart/form-data).
4. API validates (MIME type, binary signature, 5 MB limit), uploads to Supabase Storage (`article-images/{articleId}/{timestamp}.{ext}`), and records in `article_images` table.
5. On success, placeholder is replaced with the public URL. On failure, placeholder is removed and the error code is reported to the form, which words it (`adminErrorMessage` in the admin form).
6. Image upload is disabled until the article has been saved (requires `articleId`).
