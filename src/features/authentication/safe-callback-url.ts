/** Only hand NextAuth a same-origin path, including after repeated percent decoding. */
export function safeCallbackUrl(candidate: string): string {
  let decoded = candidate;
  try {
    for (let depth = 0; depth < 8; depth += 1) {
      if (!decoded.startsWith("/") || decoded.startsWith("//") ||
          /[\\\u0000-\u001f\u007f#]/.test(decoded)) return "/";
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    }
    if (!decoded.startsWith("/") || decoded.startsWith("//") ||
        /[\\\u0000-\u001f\u007f#]/.test(decoded) || /%[0-9a-f]{2}/i.test(decoded)) return "/";
    const parsed = new URL(candidate, "https://calendar.invalid");
    return parsed.origin === "https://calendar.invalid" ? candidate : "/";
  } catch {
    return "/";
  }
}
