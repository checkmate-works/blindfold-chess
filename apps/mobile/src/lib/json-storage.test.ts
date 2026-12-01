import AsyncStorage from "@react-native-async-storage/async-storage";
import { describe, expect, it, vi } from "vitest";

import { readStoredJson } from "./json-storage";

describe("readStoredJson", () => {
  it("is undefined when nothing is stored under the key", async () => {
    await expect(readStoredJson("missing")).resolves.toBeUndefined();
  });

  it("is undefined when storage cannot be read, instead of rejecting", async () => {
    vi.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error("io"));
    await expect(readStoredJson("k")).resolves.toBeUndefined();
  });

  it("is undefined when the stored string is not JSON", async () => {
    await AsyncStorage.setItem("k", "{not json");
    await expect(readStoredJson("k")).resolves.toBeUndefined();
  });

  it("returns the parsed value unchecked, a stored null included", async () => {
    await AsyncStorage.setItem("k", JSON.stringify({ n: 1 }));
    await expect(readStoredJson("k")).resolves.toEqual({ n: 1 });
    await AsyncStorage.setItem("k", "null");
    await expect(readStoredJson("k")).resolves.toBeNull();
  });
});
