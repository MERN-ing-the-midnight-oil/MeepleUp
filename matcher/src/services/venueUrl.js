/**
 * Flyer QR target. Production base is `/matcher/`, so the public URL is
 * `https://meepleup.com/matcher/v/{venueId}`.
 */
export function venueJoinUrl(venueId, { origin, base } = {}) {
  const root = origin ?? (typeof window !== "undefined" ? window.location.origin : "");
  const prefix = base ?? (import.meta.env?.BASE_URL || "/");
  const normalized = `${root}${prefix}`.replace(/\/?$/, "/");
  return `${normalized}v/${encodeURIComponent(venueId)}`;
}
