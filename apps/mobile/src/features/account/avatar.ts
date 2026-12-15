import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

import {
  callMobileApi,
  errorCodeOf,
  failureCodeOf,
} from "../../auth/api-client";

/**
 * The side the picked photo is scaled down to before it is sent. The server
 * stores a 256px square (`replaceAvatar` on the web); twice that keeps the
 * crop sharp through the server's own resize while keeping the upload far
 * under the web's 2 MB cap, which a full-size phone photo would exceed.
 */
const UPLOAD_PIXEL_SIZE = 512;
const UPLOAD_JPEG_QUALITY = 0.85;

/**
 * The multipart body for `POST /avatar`: the saved JPEG as the `file` field.
 *
 * The part is an expo-file-system `File`, not React Native's
 * `{ uri, name, type }` object. Expo replaces the global `fetch` with
 * `expo/fetch` at startup (unless the build sets `EXPO_PUBLIC_USE_RN_FETCH`),
 * and its multipart encoder reads each file part through `bytes()`; it throws
 * on a `{ uri }` object before any request is made, which `callMobileApi`
 * reports as `offline`. A `File` carries `bytes()`, its name and its MIME
 * type (from the `.jpg` the manipulator saved), which become the part's
 * filename and Content-Type.
 */
export function avatarFormData(file: File): FormData {
  const form = new FormData();
  form.append("file", file as unknown as Blob);
  return form;
}

/**
 * - `cancelled` — the player closed the picker without choosing.
 * - `signedOut` / `offline` / `unavailable` — as `callMobileApi`.
 * - anything else — the server's error code (`rateLimited`,
 *   `invalid_file_type`, `file_too_large`, `upload_failed`, …), including
 *   the two of its image check: `image_rejected` (the check flagged the
 *   photo, which is not stored) and `check_unavailable` (the check could
 *   not run, so nothing was stored; trying again later may succeed).
 */
export type AvatarUploadResult =
  { avatarUrl: string } | { error: "cancelled" | string };

/**
 * Lets the player pick a photo, crops it square, and stores it as the
 * account's avatar (`POST /avatar`).
 *
 * The library opens through the system photo picker (PHPicker on iOS), which
 * runs outside the app and hands back only the chosen photo, so iOS asks for
 * no photo-library permission. There is no camera option: that would need a
 * camera permission for one rarely used path.
 *
 * The photo is re-encoded as JPEG on the device whatever it was (HEIC on
 * most iPhones), since the server takes JPEG, PNG and WebP only.
 *
 * The upload makes the photo data the app collects, which App Store
 * Connect's App Privacy must declare: Photos or Videos, linked to the user,
 * not used for tracking, for app functionality. App Privacy has no public
 * API, so nothing checks the declaration and it is edited by hand in App
 * Store Connect's web UI; it was not made when the upload was added, so
 * confirm it before submitting a build for review.
 */
export async function pickAndUploadAvatar(): Promise<AvatarUploadResult> {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: "images",
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  const asset = picked.canceled ? undefined : picked.assets[0];
  if (!asset) return { error: "cancelled" };

  const rendered = await ImageManipulator.manipulate(asset.uri)
    .resize({ width: UPLOAD_PIXEL_SIZE, height: UPLOAD_PIXEL_SIZE })
    .renderAsync();
  const image = await rendered.saveAsync({
    format: SaveFormat.JPEG,
    compress: UPLOAD_JPEG_QUALITY,
  });

  const response = await callMobileApi("/avatar", {
    method: "POST",
    body: avatarFormData(new File(image.uri)),
  });
  if (typeof response === "string") return { error: response };
  if (!response.ok) {
    return { error: (await errorCodeOf(response)) ?? "serverError" };
  }
  const body = (await response.json().catch(() => ({}))) as {
    avatarUrl?: unknown;
  };
  return typeof body.avatarUrl === "string"
    ? { avatarUrl: body.avatarUrl }
    : { error: "serverError" };
}

/** Clears the avatar (`DELETE /avatar`). Returns null on success. */
export async function removeAvatar(): Promise<string | null> {
  const response = await callMobileApi("/avatar", { method: "DELETE" });
  return failureCodeOf(response);
}
