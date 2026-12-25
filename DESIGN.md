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
| **Trophy shelf** | Achievements | JEE Advanced 2025 AIR 673, JEE Main 2025 AIR 1233, Codeforces, Handball Nationals (Class X), hackathons (SIH – VERTEX, KLA Image Restoration, IICPC). New wins = new trophy. The Codeforces row takes the live numbers (`live: codeforces` in `src/data/achievements.yaml`): its title is the best rank ("Codeforces Expert"), then the best rating, the current one and the rated contests, with "as of <date>" in small mono under it. The problems solved are left out (see Sticky notes). |
| **Wall calendar** | Experience timeline | Scroll timeline; the page tears/flips per entry. |
| **Sticky notes** on the monitor edge | Live numbers | Two notes printed on a canvas texture (`src/lib/desk/notes.ts`), from Codeforces (handle Asish_Uchiha): "Codeforces", the best rating, "max · <rank>" and "now <rating> <rank>"; then "Contests", the rated contests and "rated on Codeforces". The problems solved are left out everywhere: no count the public API allows gives the profile's "solved for all time" (670 on 23 Dec 2026, against 648 by contest and letter, 645 by name), so `SOLVED_RULE` in `src/lib/live-numbers.ts` is null. If a matching count is found, the second note reads "Solved", the count, "problems" and, as a fact of its own, "<n> rated contests". How much a note shows follows its size in the Projects close-up on that screen, as the screen's windows do, so no word there is under 13 px: on a smaller screen the lines go first, then the label, leaving the number alone. The home view shows the same notes, smaller. Fetched at build time (section 7). Digits roll like an odometer (section 5). |
| **Cricket bat + ball** | About + Q&A | The existing Q&A (why CS, Virat Kohli, perfect day) kept almost word for word. |
| **Phone** | Contact | Email, LinkedIn, GitHub, Codeforces. Send button turns into a tick. |
| **Printed résumé** | Résumé PDF | Paper slides out of a tray; download link. |
| **Desk lamp** | Theme toggle | Click the lamp: light ↔ dark. The new theme spreads from the lamp like ink (dark-mode wipe). |
| **Paper ball + bin** | Easter egg | Drag the ball over the desk and let go: it flies on at the speed it was moving, under gravity, and bounces off the desk, the wall, the bin's rim and walls and the other objects (`src/lib/desk/paper-ball.ts`). A click without a drag, Enter or Space throws a fixed arc that always lands. A ball in the bin stays there (up to three show, piled), and the score under the bin says "In the bin", then "2 in a row" and on; a miss says "Missed", which fades after 2 s. Either way a new ball crumples in at home. While the ball is away a small soft shadow follows it and the desk's baked shadow is the one drawn without it. Never on the main path: one button over the ball, "Throw a paper ball", last in the desk's Tab order, in no tour, hidden while a panel or the tour is open, and only on the live desk (phones have no ball to throw). Its throw's code loads the first time the ball is pointed at or focused. |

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

Live numbers: on the sticky notes JetBrains Mono, the number bold; in Achievements the figures are
Manrope bold with tabular digits, standing out by weight rather than a second typeface, every digit
one width so nothing shifts as they roll.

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
| Numbers | Odometer roll, once, when visible: each digit on its own wheel, 280 ms ease-out, the turning wheels 30 ms apart, up for a rise and down for a fall (`src/lib/odometer.ts`). In Achievements a number rolls up from 0 once half of it is in view; one already showing as the page starts stays still. Its wheels are drawn at build time, their digits generated content, and roll with CSS, so the page's script (inlined, under 0.4 KB gzipped) only says when; without it, and in print, the numbers stand as they are. The number's own text never changes under the wheels, for screen readers, find in page and copying. On the desk the notes are drawn first with the poster's numbers and roll to the build's once the scene has faded in, only if they differ; words that change fade across. Reduced motion: static, the build's numbers from the first frame. |
| Paper ball | Pointed at or focused, it lifts as the objects do, with its label. Held, it follows the pointer directly, rolling as it goes; let go, it keeps the speed it had over the last 80 ms, tossed up in proportion, and falls under real gravity, stepped at 240 Hz. A new ball crumples in at home: from scale 0.97, squashed and turned 30°, 240 ms ease-out; a missed one shrinks away 20% faster, easing in. The score grows from the bin like a label and its count rolls like an odometer. The scene draws only while a ball moves. Reduced motion: any throw lands in the bin, and the new ball is home, in one frame. |
| Idle | Very slow ambient motion only (steam from a mug, screen flicker). Nothing loops fast. |

## 6. Mobile

Recompose, don't shrink. Phones get the **shelf**: windows narrower than 768 px, and touch screens 500 px tall or less (a phone on its side; `SHELF_QUERY` in `src/lib/desk/capabilities.ts`). The mode is decided before the first paint and again whenever the window crosses that line or a phone turns, without a reload (`src/scripts/desk-mode-watch.ts`): narrowing hides the desk and every layer only it shows (its poster and scene, the screen's glow, the lamp's pool, the paper grain, the objects' buttons and label, the tour pill, the paper ball and its score), and it stops drawing; widening again places them where they were; widening a page opened at phone width loads the desk then. Phones never make a WebGL context.
- **The shelf:** the seven objects with panels down the page, one frame each, in tour order then the résumé and the phone. Each frame has its count ("1 of 7"), its name, a still of the live scene rendered at build time (`npm run posters`; AVIF and WebP, 720 and 1080 px, both themes), a one-line caption (`src/data/shelf.ts`) and an Open link; a tap anywhere on the frame opens it. Frames are 75svh tall so the next one peeks in, and the page snaps to them with `scroll-snap-type: y proximity` and no snap stop, so a flick runs past several. The first frame has "Skip to sections ↓", left to the page. Only the shown theme's stills load, each as its frame comes within half a screen.
- **The sheet:** a tap opens the same panel as a sheet over the whole screen (section 5). Its address, Esc, the close button and focus going back work as on the desk; on the shelf, Back and Forward bring back only a panel that was open there. An open panel changes between docked and sheet at once as the mode changes.
- **Tilt:** "Tilt to look around", a pill on the first still, offered only on a touch screen that reports how it is held, and not with reduced motion. Pressing it asks iOS for permission then, and only then; a no, or no reading within a second, hides it and hands focus to the frame's link. With tilt on, every still moves inside its frame with the phone, smoothed, at most 8 px, from how it was held when tilt came on, slowly following a new grip. It is measured from which way is up as the phone sees it, so it never jumps as the phone passes upright. Without tilt, a finger dragged sideways nudges a still, rubber-banding to 8 px, and it springs back keeping the finger's speed; the drag opens nothing.
- Quick view stays one tap away in the top bar, and is the default on very slow connections (`navigator.connection.saveData`).
- **The first screen:** the top bar is one row on every phone. Below 30rem the lamp button shows its lamp alone, a 44 px square, its words kept as its accessible name. Above the shelf the hero ends 24 px before the first frame, so the laptop's still starts within the first screen at 375 by 667 and 390 by 844.
Upright tablets (768 px and wider) keep the live desk, with its stage no taller than 0.86 of its width (`PORTRAIT_STAGE_HEIGHT_RATIO`): the desk fills the width, so more height only adds blank wall above it and empty desk below, and this keeps both to a quarter of the stage. The page's next section shows under the desk. Landscape stages still fill the screen below the top bar.

## 7. Performance and accessibility budgets

- Lighthouse ≥ 95 for performance and accessibility on the Quick view; ≥ 92 performance on the 3D view (desktop, 3 consecutive runs at full CPU speed and 3 on a CPU twice as slow); ≥ 95 performance and 100 accessibility on `/` on mobile, where it is the shelf.
- Initial load ≤ 1.5 MB. The 3D scene lazy-loads after a static poster image of the desk is shown.
- The desk's JavaScript ≤ 250 KB gzipped, the paper ball's throw included once it has loaded (`tests/e2e/desk-perf.spec.ts`). The throw is a chunk of its own, loaded the first time the ball is pointed at or focused, with the loose ball, the pile and its shadow; a first visit carries only the ball's button and the ball at home. A throw links no new shader program: every piece is drawn with materials the desk already uses.
- A phone's first visit to `/` ≤ 500 KB transferred, aimed at ≤ 180 KB; no WebGL on phones.
- The shelf, sheet, tilt, mode-switching and first-screen specs run on WebKit (an emulated iPhone 13) as well as Chromium.
- **Live numbers** are fetched at build time only, never at page load (`scripts/fetch-live-numbers.mjs`, Codeforces `user.info` and `user.rating`; `user.status` too if the solved count is shown). The committed `src/data/live-numbers.json`, with its fetched-at date, is the cache: a fetch that fails or returns something wrong keeps it, with a warning, and never fails the build or shows 0. The posters and stills are drawn from it and its numbers are part of their fingerprint, so refresh it by hand with `npm run numbers`, then `npm run posters`.
- **Daily rebuild:** `.github/workflows/deploy.yml` also runs every day at 00:30 UTC (06:00 in India): fetch, unit tests (which check the fetched numbers), build, deploy. It skips the browsers and the end-to-end suite, as the code has not changed since main last passed them; pushes and pull requests run everything. GitHub turns a public repository's schedules off after 60 days with no activity, so `.github/workflows/keepalive.yml` runs on the 1st of each month and pushes an empty commit to main if main has been quiet for 20 days or more (20 + 31 < 60). Its push starts no other workflow.
- Models: stylised low-poly, built in code from three.js geometry (bevelled boxes, lathes and extrusions), merged into one mesh per object and material; about 5,000 triangles for the whole desk, and no model files to download.
- Every object is reachable by keyboard (Tab order follows the tour, then the tour's pill, then the paper ball's button), has an accessible name, and its panel is a proper dialog. The paper ball's score is a status, read out as it changes.
- `prefers-reduced-motion`: no camera flights (cut instead), no idle motion.
- Every page is walked by keyboard and checked for motion (`tests/e2e/keyboard.spec.ts`): Tab starts at the skip link and reaches every control with its focus ring, then leaves the page, held nowhere; with reduced motion nothing moves on its own, after load or a scroll to the end. Only the case studies' reading bar still follows the scroll.
- **Analytics:** GoatCounter, which sets no cookie, so there is no banner. One value turns it on: `GOATCOUNTER_CODE` in `src/data/analytics.ts`, null (off) until the site has a code; a code that is not a GoatCounter site code fails the build. Off, no page carries a tag or a byte for it. On, each page carries an inline beacon (`src/lib/analytics.ts`, about 0.4 KB once the page is compressed, and no request of its own) that waits for load, then for the browser to be idle, and asks `CODE.goatcounter.com/count` for a 1 by 1 image with the page's path, title, referrer and screen. It counts nothing off the site's own host, in an automated browser, or with Do Not Track or Global Privacy Control.
