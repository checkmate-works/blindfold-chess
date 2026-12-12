import { useWindowDimensions } from "react-native";

/**
 * The system text size as a multiplier (1 is the default size), for a part
 * that has to size a box around scaled text. Read from
 * `useWindowDimensions` so feature code gets the scale without the window's
 * size; it re-renders the caller when the player changes the text size.
 */
export function useFontScale(): number {
  return useWindowDimensions().fontScale;
}
