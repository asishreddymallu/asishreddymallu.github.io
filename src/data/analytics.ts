/**
 * The site's GoatCounter code: the name of its dashboard at CODE.goatcounter.com. While it is null,
 * analytics is off and no page carries a tag or a byte for it; set, every page counts its visits
 * (src/lib/analytics.ts). The build fails on a code that is not a GoatCounter site code.
 */
export const GOATCOUNTER_CODE: string | null = null;
