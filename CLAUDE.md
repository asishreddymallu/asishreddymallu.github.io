# CLAUDE.md: Asish's portfolio

## What this project is
Personal portfolio of Asish Reddy Mallu (B.Tech CSE, IIT Hyderabad, 2029).
Concept: **Asish's study desk in 3D**: each object on the desk opens a part of the site.
The full design system is in `DESIGN.md`. Read it before any UI work and follow it exactly.

## Stack (target)
- **Astro + TypeScript** for pages, the `/quick` view and case-study pages (Markdown content collections).
- **React island** for the 3D desk: **React Three Fiber + drei**, loaded lazily (`client:visible`) after a static poster.
- **Camera moves are a hand-written tween** (`src/lib/desk/flight.ts`, stepped by the scene's own frames), no GSAP; panels grow and shrink with the Web Animations API. **Lenis** for smooth scroll on Quick view and case studies.
- Hosting: GitHub Pages via the official Astro Action. Repo to be renamed `asishreddymallu.github.io`.
- The old vanilla site (index.html, script.js, style.css, the 180-frame ezgif sequence) is replaced, not extended.

## Content rules
- Projects live in `src/content/projects/*.md`. One file = one laptop window (with its sticker chip) + one case-study page. Never hard-code projects in components.
- Only real projects with code or a demo. Do not show the old placeholder cards (DSA Visualizer, AI Resume Analyzer, CP Tracker, RC car without photos).
- Keep the existing Q&A answers almost word for word.
- Live numbers (Codeforces best and current rating, rated contests) are fetched at build time, never at page load. The solved count is left out: no API count matches the profile's.

## Workflow (ECC)
- `/ecc:plan` before each feature; build one feature at a time; `/code-review` before every commit.
- After each feature: run the site, test keyboard navigation, reduced motion and a phone viewport.

## Website craft rules (follow in every UI you build)

### Motion
- UI animations stay under 300 ms; dropdowns 150–250 ms. Exits are ~20% shorter than entrances and leave faster than they arrive.
- Ease-out for entrances, ease-in-out for things that move. Never linear. Move along arcs, not straight lines.
- Entrances start from scale 0.97 + opacity 0, never from scale 0. Popovers start at 0.95.
- Buttons: `button:active { scale: 0.97 }` with `transition: scale 150ms ease-out`.
- Origin awareness: popovers, menus and panels grow from the trigger/click point and exit back into it.
- Stagger list rows by ~30 ms. Never animate everything at once.
- Animate only transform and opacity, never top/left/width/height.
- Accordions: `:root { interpolate-size: allow-keywords }`.
- Steppers/tabs slide in from the direction of travel instead of cross-fading.
- Invalid field: shake (translateX 0,-10,10,-6,6,-3,0 px over 360 ms) and show the error in words.
- Theme switch: ink wipe from the lamp; otherwise disable transitions while switching.
- Tooltips: delay only the first one; once one is open, show the rest instantly.
- Flicks/drags: on release hand off to a spring that keeps the release velocity. Ends rubber-band and spring back.
- Motion is interruptible. Don't tween while the user is dragging; track the pointer directly.
- No bounce on everyday UI. The more often something is used, the less it animates.
- Overlap old and new states (crossfade + slight blur); masks/clip-path for reveals.
- Confirm success with a drawn tick. Numbers roll like an odometer.
- Respect `prefers-reduced-motion` everywhere.

### UX laws
- Respond within 400 ms (skeleton/shimmer, never blank). Big, close targets; hit areas can exceed visuals.
- Few choices per view; chunk into groups of ~7. Work like sites people already know.
- One element per view looks different: the main CTA.
- Peak-end: invest in the first impression and the ending (contact).

### Polish before publish
- Shared left edges; buttons on one line; no thin small text; highlights stick out.
- One hue per colour family; eased gradients; shadows tinted with the colour beneath.
- Keep the focus ring. Nothing scrolls sideways on mobile. Full screens use `svh`.
- Fade overlapping elements as one group. Hang quote marks. Slashed zeros in code.
- Pair colour with icons/words. Meta tags + OG image (1200×630) on every page.

### Avoid the "vibe-coded" look
No harsh/rainbow gradients, purple-on-black, neon or basic pastels, radial orbs, dot grids,
pure-white background, 3-cards-in-a-row, bento grids, coloured left stripes, Lucide-everywhere,
sparkle icons, generic drop shadows, liquid glass, terminal-window mockups, fake testimonials,
emojis, em dashes, Inter/Geist/Space Grotesk.

## Launch checklist
404 page · meta title + description per page · OG image · favicon set · robots.txt · sitemap.xml ·
alt text · privacy-friendly analytics (GoatCounter) · real contact details · success states ·
mobile tested · Lighthouse budgets from DESIGN.md met.
