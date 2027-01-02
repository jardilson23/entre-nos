/** Aceita o link completo do convite ou só o código. Devolve o código ou null. */
export function extractInviteToken(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  let candidate = text;
  try {
    const url = new URL(text);
    candidate = url.pathname;
  } catch {
    /* não é URL: pode ser só o código */
  }
  const parts = candidate.split("/").filter(Boolean);
  const token = (parts[parts.length - 1] ?? "").split(/[?#]/)[0];
  return /^[A-Za-z0-9_-]{20,}$/.test(token) ? token : null;
}
