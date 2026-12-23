# DESIGN.md: Asish's Desk

The portfolio is **Asish's study desk in 3D**. Every part of the site is an object on the desk.
Visitors explore by clicking objects or by following a short guided tour. Recruiters can skip
all of it with **Quick view**, a plain fast page.

The concept is about the person, not about any one project. New projects never need a redesign:
each one becomes a new window on the laptop's screen, with its sticker chip.

---

## 1. Scene and object map

| Object on the desk | Opens | Notes |
| --- | --- | --- |
| **Laptop** | Projects | Each project is a window on the screen: a paper card with its sticker chip (label and accent from its `sticker` frontmatter), its title and year and a one-line summary, or the chip and title alone where more would not stay legible. The title is the project's `windowTitle` frontmatter if it has one, else its `title` less any parenthetical at its end ("MailTrace (team VERTEX)" shows as "MailTrace"), and no title is cut on a screen from 1024 by 768 up. Added from `src/content/projects/*.md`, so a new file = a new window. Clicking a window opens its case-study page. |
| **Notebook** | Skills | Opens with a page-turn. Skills are grouped by what proves them ("C++ → Codeforces, DSA lab"), never self-rated bars. |
| **Trophy shelf** | Achievements | JEE Advanced 2025 AIR 673, JEE Main 2025 AIR 1233, Handball Nationals (Class X), hackathons (SIH – VERTEX, KLA Image Restoration, IICPC). New wins = new trophy. |
| **Wall calendar** | Experience timeline | Scroll timeline; the page tears/flips per entry. |
| **Sticky notes** on the monitor edge | Live numbers | Codeforces rating (handle Asish_Uchiha), problems solved, GitHub repos. Fetched at build time. Digits roll like an odometer. |
| **Cricket bat + ball** | About + Q&A | The existing Q&A (why CS, Virat Kohli, perfect day) kept almost word for word. |
| **Phone** | Contact | Email, LinkedIn, GitHub, Codeforces. Send button turns into a tick. |
| **Printed résumé** | Résumé PDF | Paper slides out of a tray; download link. |
| **Desk lamp** | Theme toggle | Click the lamp: light ↔ dark. The new theme spreads from the lamp like ink (dark-mode wipe). |
| **Paper ball + bin** | Easter egg | Flick paper balls into the bin (spring physics, score counter). Never on the main path. |

**Guided tour:** a small secondary pill, "Take the tour →", sits at the bottom centre of the live desk (not in the hero, which keeps Résumé and Get in touch only). It shows once the desk is ready and while no panel or tour is open, and stays clear of every object's hit area. It flies the camera through five stops in a fixed order: laptop, notebook, trophy shelf, calendar, bat and ball. Each stop has a caption card (a sentence or two, `src/data/tour.ts`) in the column the object's panel would take, with "2 of 5", Back, Next, Skip tour and an Open that grows the object's panel into the same view. The last card ends with Finish and a "Get in touch" link that opens the Contact panel. `Esc` and Skip end it, ← and → step, focus stays in the card, nothing advances by itself, and it ends back at the home view with focus on the pill.

**On phones** the objects with panels come one at a time down a shelf instead, in tour order, then the résumé and the phone (section 6).

**Quick view:** a toggle in the top bar, also at `/quick`. Plain HTML with the same content, same type and colours, no WebGL. This is what search engines and no-JS visitors get.

## 2. Two moods = two themes

| Token | Day desk (light) | Night desk (dark) | Use |
| --- | --- | --- | --- |
| `--bg` | `#F3EEE4` warm paper | `#14120F` warm ink | Page background |
| `--surface` | `#FFFDF8` | `#1E1B17` | Cards, panels |
| `--text` | `#1C1A17` | `#EFE8DA` | Body text |
| `--muted` | `#6B645A` | `#A39A8B` | Secondary text (still ≥ 4.5:1 contrast) |
| `--lamp` | `#E39B2D` | `#F2A541` | Primary accent: CTAs, focus, lamp glow |
| `--ball` | `#B23A2E` | `#D0533F` | Secondary accent: highlights, the one Von Restorff element per view |
| `--screen` | `#2F7F7A` | `#4FA39D` | Laptop-screen teal; links inside project content |

Rules:
- Only these colours. All tints/shades of an accent keep its hue.
- Gradients are eased (multi-stop) and subtle, never harsh two-stop or rainbow.
- Shadows are tinted with the colour beneath them (warm), never neutral grey.
- Background texture: very light **paper grain** (day) / **grainy gradient under the lamp pool** (night). No dot grids, no radial orbs.
- Error colour is `--ball`, always paired with an icon and words (not colour alone).

## 3. Type

| Role | Font | Size (desktop / mobile) |
| --- | --- | --- |
| Display (name, section titles) | **Fraunces** (variable, soft optical size) | clamp(2.5rem, 6vw, 5.5rem) |
| Body | **Manrope** | 1.0625rem / 1rem, line-height 1.6 |
| Labels, numbers, code | **JetBrains Mono** (slashed zero on) | 0.8125rem, letter-spacing 0.02em |

Rules: no Inter / Geist / Space Grotesk; no em dashes in UI copy; no "it's not X, it's Y" lines; no
emojis in UI; hang quote marks in the Q&A; nothing smaller than 13 px; buttons stay on one line.

Each font is cut to the glyphs and axes the site uses (`npm run fonts`, `src/lib/fonts.ts`): Fraunces
only for the name and headings, JetBrains Mono loaded only where it is set. Only Manrope, the body
font on every first screen, is preloaded.

## 4. Spacing, shape, layout

- 8 px spacing scale: 4, 8, 12, 16, 24, 32, 48, 64, 96, 128.
- Radius: 6 px for small controls, 14 px for panels. Not everything rounded the same.
- Panels that open from objects are paper/notebook-like: a slight paper texture, 1 px warm border, tinted shadow.
- Max text width 68 ch. Every text block in a panel starts on one shared left edge.
- Full-height sections use `svh`.

## 5. Motion

Follow the **Rules for Claude** in `CLAUDE.md` (durations, easing, scale 0.97, springs, reduced motion). Site-specific motion:

| Moment | Motion |
| --- | --- |
| First load | Lamp flickers on (≤ 600 ms), then the name rises with a mask; loader is a small "pencil writing" line, not a spinner. |
| Hero line | "Asish Reddy Mallu" + rotating word: "builds software" / "solves problems" / "competes on Codeforces". |
| Hover on object | Object lifts 4–6 px with a soft spring, cursor-origin glow, label tooltip (first tooltip delayed, the rest instant). |
| Open object | Camera eases to the object (≈ 700 ms, ease-in-out, along an arc); panel opens from the object's screen position (origin awareness). |
| Close | Reverse, 20% faster. `Esc` and a visible close button always work. |
| Night focus light | At night, a soft light comes up on the object the camera visits (an open panel or a tour stop) once it lands, 280 ms ease-out, and goes 20% faster as the camera leaves. It moves to the next object only once dark, so it never slides across the desk. Cut with reduced motion. |
| Sheet (phones) | A frame's panel opens as a sheet over the whole screen, revealed by a clip from the still that was tapped (280 ms ease-out, with opacity) and shrunk back into it 20% faster. The grab bar drags it: down it follows the finger, up it rubber-bands. Let go, it springs back, or goes on down keeping the finger's speed once dragged or thrown past a quarter of the screen. Reduced motion: it still follows the finger, and is put back or away at once. |
| Theme | Lamp click (or the top bar's switch) → the new theme spreads from that control as a circle, ≈ 500 ms ease-out, a view transition. The desk's lighting is drawn once inside it, so the wipe never shows two themes, and the hover is held as it is while it plays, so the label and the lifted object do not replay after it. Reduced motion, or no view transitions: an instant swap. |
| Numbers | Odometer roll, once, when visible. |
| Idle | Very slow ambient motion only (steam from a mug, screen flicker). Nothing loops fast. |

## 6. Mobile

Recompose, don't shrink. Phones get the **shelf**: windows narrower than 768 px, and touch screens 500 px tall or less (a phone on its side; `SHELF_QUERY` in `src/lib/desk/capabilities.ts`). The mode is decided before the first paint and again whenever the window crosses that line or a phone turns, without a reload (`src/scripts/desk-mode-watch.ts`): narrowing hides the desk and it stops drawing; widening a page opened at phone width loads the desk then. Phones never make a WebGL context.
- **The shelf:** the seven objects with panels down the page, one frame each, in tour order then the résumé and the phone. Each frame has its count ("1 of 7"), its name, a still of the live scene rendered at build time (`npm run posters`; AVIF and WebP, 720 and 1080 px, both themes), a one-line caption (`src/data/shelf.ts`) and an Open link; a tap anywhere on the frame opens it. Frames are 75svh tall so the next one peeks in, and the page snaps to them with `scroll-snap-type: y proximity` and no snap stop, so a flick runs past several. The first frame has "Skip to sections ↓", left to the page. Only the shown theme's stills load, each as its frame comes within half a screen.
- **The sheet:** a tap opens the same panel as a sheet over the whole screen (section 5). Its address, Esc, the close button and focus going back work as on the desk; on the shelf, Back and Forward bring back only a panel that was open there. An open panel changes between docked and sheet at once as the mode changes.
- **Tilt:** "Tilt to look around", a pill on the first still, offered only on a touch screen that reports how it is held, and not with reduced motion. Pressing it asks iOS for permission then, and only then; a no, or no reading within a second, hides it and hands focus to the frame's link. With tilt on, every still moves inside its frame with the phone, smoothed, at most 8 px, from how it was held when tilt came on, slowly following a new grip. It is measured from which way is up as the phone sees it, so it never jumps as the phone passes upright. Without tilt, a finger dragged sideways nudges a still, rubber-banding to 8 px, and it springs back keeping the finger's speed; the drag opens nothing.
- Quick view stays one tap away in the top bar, and is the default on very slow connections (`navigator.connection.saveData`).
Upright tablets (768 px and wider) keep the live desk, with its stage no taller than 0.86 of its width (`PORTRAIT_STAGE_HEIGHT_RATIO`): the desk fills the width, so more height only adds blank wall above it and empty desk below, and this keeps both to a quarter of the stage. The page's next section shows under the desk. Landscape stages still fill the screen below the top bar.

## 7. Performance and accessibility budgets

- Lighthouse ≥ 95 for performance and accessibility on the Quick view; ≥ 92 performance on the 3D view (desktop, 3 consecutive runs at full CPU speed and 3 on a CPU twice as slow); ≥ 95 performance and 100 accessibility on `/` on mobile, where it is the shelf.
- Initial load ≤ 1.5 MB. The 3D scene lazy-loads after a static poster image of the desk is shown.
- A phone's first visit to `/` ≤ 500 KB transferred, aimed at ≤ 180 KB; no WebGL on phones.
- The shelf, sheet, tilt and mode-switching specs run on WebKit (an emulated iPhone 13) as well as Chromium.
- Models: stylised low-poly, built in code from three.js geometry (bevelled boxes, lathes and extrusions), merged into one mesh per object and material; about 5,000 triangles for the whole desk, and no model files to download.
- Every object is reachable by keyboard (Tab order follows the tour), has an accessible name, and its panel is a proper dialog.
- `prefers-reduced-motion`: no camera flights (cut instead), no idle motion.
