/** Premier paramètre de route Expo (string | string[] | undefined). */
export function firstSearchParam(
  raw: string | string[] | undefined,
): string | undefined {
  if (Array.isArray(raw)) {
    const first = raw.find((item) => typeof item === 'string' && item.length > 0);
    return first;
  }
  if (typeof raw === 'string' && raw.length > 0) {
    return raw;
  }
  return undefined;
}
