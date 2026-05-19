import { useColorScheme as useRNColorScheme } from "react-native";

/**
 * Narrowed `useColorScheme` — RN 0.83's type widened to include
 * `'unspecified'` and `null`, but every call site here only cares about
 * `'light' | 'dark'`. Fall back to `'light'` for the other values.
 */
export function useColorScheme(): "light" | "dark" {
  const scheme = useRNColorScheme();
  return scheme === "dark" ? "dark" : "light";
}
