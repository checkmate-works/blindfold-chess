import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Reads the JSON value stored under `key`, or undefined when there is none
 * to use: nothing stored, storage that could not be read (`getItem`
 * rejected), or a string that is not JSON.
 *
 * The three are not told apart because every caller treats them alike — a
 * device copy it cannot use is the same as no copy, and what the server
 * answers next takes its place. A parsed value is returned as is (including a
 * stored `null`), since storage is not trusted to hold what was written: the
 * caller checks its shape, and anything else it needs (whose copy it is)
 * before using it.
 */
export async function readStoredJson(
  key: string,
): Promise<unknown | undefined> {
  const stored = await AsyncStorage.getItem(key).catch(() => null);
  if (stored === null) return undefined;
  try {
    return JSON.parse(stored) as unknown;
  } catch {
    return undefined;
  }
}
