/** Anything with a scheme (https:, mailto:), a fragment or protocol-relative. */
const NOT_SITE_RELATIVE = /^(?:[a-z][a-z\d+.-]*:|#|\/\/)/i;

/**
 * Prefixes a site path with the configured base, so links keep working if
 * the site ever moves off the domain root. External links pass through.
 */
export function withBase(path: string, base: string = import.meta.env.BASE_URL): string {
  if (NOT_SITE_RELATIVE.test(path)) return path;
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return `${prefix}${path.replace(/^\/+/, '')}`;
}
