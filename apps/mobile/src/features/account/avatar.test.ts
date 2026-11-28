import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFormDataPatch } from "expo/src/winter/FormData";
import { convertFormDataAsync } from "expo/src/winter/fetch/convertFormData";

import { avatarFormData } from "./avatar";

vi.mock("expo-image-picker", () => ({}));
vi.mock("expo-image-manipulator", () => ({}));
vi.mock("../../auth/api-client", () => ({}));
vi.mock("expo-file-system", () => ({ File: class {} }));

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

/** expo-file-system's `File` as the encoder sees it: name, type, bytes(). */
class FakeFile {
  readonly name = "8C1F.jpg";
  readonly type = "image/jpeg";
  async bytes() {
    return JPEG;
  }
}

/**
 * React Native's FormData keeps its entries in `_parts`; Expo's runtime
 * patches it at startup (`installFormDataPatch`) the same way here, so the
 * test encodes exactly what the app's `fetch` (`expo/fetch`) would.
 */
class ReactNativeFormData {
  _parts: unknown[] = [];
  getParts() {
    return this._parts;
  }
}

describe("avatarFormData", () => {
  const original = globalThis.FormData;
  beforeEach(() => {
    installFormDataPatch(ReactNativeFormData as unknown as typeof FormData);
    globalThis.FormData = ReactNativeFormData as unknown as typeof FormData;
  });
  afterEach(() => {
    globalThis.FormData = original;
  });

  it("encodes through expo/fetch's multipart encoder", async () => {
    const form = avatarFormData(new FakeFile() as never);
    const { body, boundary } = await convertFormDataAsync(form, "B");
    const text = new TextDecoder("latin1").decode(body);

    expect(boundary).toBe("B");
    expect(text).toContain(
      'content-disposition: form-data; name="file"; filename="8C1F.jpg"',
    );
    expect(text).toContain("content-type: image/jpeg");
    expect(text).toContain(new TextDecoder("latin1").decode(JPEG));
  });

  it("documents why a React Native { uri } part is not used", async () => {
    const form = new FormData();
    form.append("file", {
      uri: "file:///a.jpg",
      name: "a.jpg",
      type: "image/jpeg",
    } as unknown as Blob);
    await expect(convertFormDataAsync(form)).rejects.toThrow(
      "Unsupported FormDataPart implementation",
    );
  });
});
