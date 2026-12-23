/**
 * Told on `document` once the desk scene has drawn a theme change. The lamp's
 * ink wipe (theme-toggle.ts) waits for it inside its view transition, so the
 * new lighting is in the picture the wipe reveals, and never meets the new
 * colours late. A module of its own, so the page's theme script hears of the
 * scene without loading the scene's code (src/components/desk/scene/mount.tsx).
 */
export const DESK_THEME_DRAWN_EVENT = 'desk:theme-drawn';
