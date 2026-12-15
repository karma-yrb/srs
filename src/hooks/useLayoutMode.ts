import { useWindowDimensions } from 'react-native';

/** Breakpoint desktop web : navigation latérale / contenu centré. */
export const DESKTOP_BREAKPOINT = 900;

export function useLayoutMode() {
  const { width } = useWindowDimensions();
  const isWide = width >= DESKTOP_BREAKPOINT;

  return {
    width,
    isWide,
    contentMaxWidth: isWide ? 960 : undefined,
  };
}
