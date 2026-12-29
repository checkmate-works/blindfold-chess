'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import type { Editor } from '@tiptap/core';

import { readApiError } from '@/lib/http/read-api-error';
import {
  ADMIN_IMAGE_MAX_FILE_SIZE,
  ALLOWED_IMAGE_MIME_TYPES,
  isAllowedImageMimeType,
} from '@/lib/images/policy';

import { IMAGE_CLASS } from '../_lib/constants';

type UseImageUploadOptions = {
  editor: Editor | null;
  articleId?: string;
  /**
   * Told why an upload failed, as a code for the form to word: the route's
   * own, or `file_too_large` / `upload_failed` for a file refused here and
   * for an answer without one.
   */
  onImageUploadError?: (code: string) => void;
  /**
   * The URL the image is POSTed to, built from the article's ID. Omitted, it
   * is the admin route {@link adminArticleImageEndpoint}; the member editor
   * passes its own route. Every endpoint answers alike: 201 with the stored
   * image's `publicUrl` (and optionally `altText`) as JSON.
   */
  uploadEndpoint?: (articleId: string) => string;
};

/** The admin upload route, used when no other endpoint is given. */
export function adminArticleImageEndpoint(articleId: string): string {
  return `/api/admin/articles/${articleId}/images`;
}

/**
 * Hook that manages image upload lifecycle for the Tiptap article editor.
 *
 * Upload flow:
 * 1. Insert a transparent 1x1 GIF placeholder node into the editor at cursor position.
 * 2. POST the file as multipart/form-data to `uploadEndpoint(articleId)` (by default
 *    the admin route `/api/admin/articles/[id]/images`).
 * 3. On success, replace the placeholder with the final Supabase Storage public URL.
 * 4. On failure, remove the placeholder and report the error code.
 *
 * @remarks
 * - Upload is disabled until the article has been saved (no `articleId` yet),
 *   because images are stored under `article-images/{articleId}/` in Supabase Storage.
 * - Max file size: 5 MB. Accepted types: JPEG, PNG, WebP.
 * - Only one image is uploaded at a time (first file from the input/drop).
 * - Supports drag-and-drop and paste via editor `handleDrop` / `handlePaste` props.
 */
export function useImageUpload({
  editor,
  articleId,
  onImageUploadError,
  uploadEndpoint = adminArticleImageEndpoint,
}: UseImageUploadOptions) {
  const [uploadCount, setUploadCount] = useState(0);
  const isUploadingImage = uploadCount > 0;
  const imageUploadEnabled = !!articleId;
  const editorRef = useRef<Editor | null>(null);

  // Keep editor ref in sync with the latest editor instance
  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  const uploadImage = useCallback(
    async (file: File) => {
      if (!articleId || !imageUploadEnabled) return;

      if (file.size > ADMIN_IMAGE_MAX_FILE_SIZE) {
        onImageUploadError?.('file_too_large');
        return;
      }

      setUploadCount((c) => c + 1);

      const placeholderId = `upload-${Date.now()}`;
      const placeholderAttrs = {
        src: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
        alt: 'Uploading...',
        title: placeholderId,
        class: 'tiptap-image-placeholder',
      };

      const currentEditor = editorRef.current;
      if (!currentEditor) {
        setUploadCount((c) => c - 1);
        return;
      }

      currentEditor.chain().focus().setImage(placeholderAttrs).run();

      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('altText', file.name.replace(/\.[^.]+$/, ''));

        const res = await fetch(uploadEndpoint(articleId), {
          method: 'POST',
          body: formData,
        });

        if (!res.ok) {
          removePlaceholderImage(currentEditor, placeholderId);
          onImageUploadError?.((await readApiError(res)) ?? 'upload_failed');
          return;
        }

        const image = await res.json();
        replacePlaceholderImage(currentEditor, placeholderId, image.publicUrl, image.altText ?? '');
      } catch {
        removePlaceholderImage(currentEditor, placeholderId);
        onImageUploadError?.('upload_failed');
      } finally {
        setUploadCount((c) => c - 1);
      }
    },
    [articleId, imageUploadEnabled, onImageUploadError, uploadEndpoint]
  );

  const handleFiles = useCallback(
    (files: FileList | File[]) => {
      const fileArray = Array.from(files);
      for (const file of fileArray) {
        if (isAllowedImageMimeType(file.type)) {
          uploadImage(file);
          break; // Upload one at a time
        }
      }
    },
    [uploadImage]
  );

  return {
    uploadCount,
    isUploadingImage,
    imageUploadEnabled,
    handleFiles,
    acceptedImageTypes: ALLOWED_IMAGE_MIME_TYPES,
  };
}

/**
 * Find and remove a placeholder image node identified by its title attribute.
 */
function removePlaceholderImage(editor: Editor, placeholderId: string) {
  const { doc, tr } = editor.state;
  doc.descendants((node, pos) => {
    if (node.type.name === 'image' && node.attrs.title === placeholderId) {
      tr.delete(pos, pos + node.nodeSize);
      return false;
    }
  });
  if (tr.docChanged) {
    editor.view.dispatch(tr);
  }
}

/**
 * Replace a placeholder image node with the actual uploaded image.
 */
function replacePlaceholderImage(editor: Editor, placeholderId: string, src: string, alt: string) {
  const { doc, tr } = editor.state;
  doc.descendants((node, pos) => {
    if (node.type.name === 'image' && node.attrs.title === placeholderId) {
      tr.setNodeMarkup(pos, undefined, {
        src,
        alt,
        title: null,
        class: IMAGE_CLASS,
        size: 'large',
      });
      return false;
    }
  });
  if (tr.docChanged) {
    editor.view.dispatch(tr);
  }
}
