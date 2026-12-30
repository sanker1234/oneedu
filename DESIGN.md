---
name: OneEdu
description: Career guidance, structured learning and job tracking for students and early-career graduates.
colors:
  canvas: "#F8F5ED"
  panel: "#FFFDF7"
  raised: "#F2EEE2"
  overlay: "#FFFEFB"
  line: "#E3DCCB"
  line-soft: "#EDE7D9"
  ink: "#172923"
  muted: "#5B6A61"
  tertiary: "#5F7065"
  forest: "#174C3C"
  forest-deep: "#103A2D"
  forest-soft: "#E4EDE6"
  ember: "#E97962"
  ember-deep: "#A94833"
  ember-soft: "#FBEAE5"
  ember-ink: "#2B1511"
  brass: "#8A5A10"
  brass-bright: "#E9A83A"
  clay: "#B4472F"
  dust: "#2F6B7A"
  sage: "#DCE8D8"
typography:
  display:
    fontFamily: "Fraunces, 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif"
    fontWeight: 600
    lineHeight: "1.05"
    letterSpacing: "-0.02em"
  page-title:
    fontFamily: "Fraunces, 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif"
    fontSize: "2.5rem"
    fontWeight: 600
    lineHeight: "1.08"
    letterSpacing: "-0.02em"
  section-title:
    fontFamily: "Fraunces, 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif"
    fontSize: "2rem"
    fontWeight: 600
    lineHeight: "1.15"
    letterSpacing: "-0.015em"
  card-title:
    fontFamily: "Fraunces, 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: "1.25"
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Inter, 'Avenir Next', Avenir, 'Segoe UI', system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: "1.6"
  meta:
    fontFamily: "Inter, 'Avenir Next', Avenir, 'Segoe UI', system-ui, -apple-system, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: "1.25rem"
  eyebrow:
    fontFamily: "Inter, 'Avenir Next', Avenir, 'Segoe UI', system-ui, -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: "1rem"
    letterSpacing: "0.16em"
rounded:
  small: "0.375rem"
  control: "0.5rem"
  control-lg: "0.625rem"
  card: "0.9rem"
  sheet: "1.25rem"
  sheet-lg: "1.5rem"
  pill: "9999px"
spacing:
  1: "4px"
  2: "8px"
  3: "12px"
  4: "16px"
  5: "20px"
  6: "24px"
  8: "32px"
  10: "40px"
  12: "48px"
  16: "64px"
  20: "80px"
  24: "96px"
components:
  button-primary:
    backgroundColor: "{colors.forest}"
    textColor: "{colors.canvas}"
    rounded: "{rounded.control}"
    height: "40px"
    padding: "0 16px"
  button-primary-hover:
    backgroundColor: "{colors.forest-deep}"
    textColor: "{colors.canvas}"
  button-secondary:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "40px"
    padding: "0 16px"
  button-accent:
    backgroundColor: "{colors.ember}"
    textColor: "{colors.ember-ink}"
    rounded: "{rounded.control}"
    height: "40px"
    padding: "0 16px"
  button-danger:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.clay}"
    rounded: "{rounded.control}"
    height: "40px"
    padding: "0 16px"
  input:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "44px"
    padding: "10px 16px"
  card:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
  badge-neutral:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.muted}"
    rounded: "{rounded.small}"
    padding: "2px 8px"
---

# Design System: OneEdu

## Overview

**Creative North Star: "The Warm Editorial Study"**

OneEdu reads like a well-made university prospectus crossed with a working career atlas: warm paper surfaces, ink-green serif headlines, real photography and quiet ruled structure. The interface should feel considered and human rather than corporate or gamified, with the authority of a printed guide and the clarity of a study plan.

The visual voice is assured, warm and grounded. Editorial scale and contrast carry the hierarchy; color is used sparingly for action and meaning; copy states plainly what is real and what comes next without hype or invented proof. The product is a practical workspace, so the same paper-and-ink language stretches from the public landing page into the authenticated dashboard, learning studio and admin console without losing restraint.

**Key Characteristics:**
- Warm paper palette (`canvas`, `panel`, `raised`, `overlay`) with ink-green type and hairline rules.
- Fraunces display serif for headlines paired with Inter for body, labels and dense workspace data.
- Forest green as the primary action and active-state color; ember coral as a restrained accent; clay, brass and dust reserved for semantic feedback.
- Layered-paper depth: low-contrast borders, tonal surface steps and soft offset shadows instead of glass or neon halos.
- Editorial rhythm with generous section spacing, ruled dividers, compact metadata and real catalogue/product evidence only.

## Colors

A warm paper foundation with forest ink for structure and restrained semantic accents; colors are applied through design tokens, never raw palette classes or one-off hex values in components.

### Primary
- **Forest Ink** (`#174C3C`): Primary buttons, active navigation, focus outlines, brand mark, primary progress fills and key links. Deep variant (`#103A2D`) is the hover state; soft wash (`#E4EDE6`) is for gentle selected or informational surfaces.
- **Ember Coral** (`#E97962`): Small brand/status accents, the accent button fill and the logo dot. Use `ember-600` (`#A94833`) for coral text on paper surfaces so contrast stays accessible; `ember-soft` (`#FBEAE5`) is its wash. Text on solid ember uses `ember-950` (`#2B1511`).

### Tertiary
- **Harvest Brass** (`#8A5A10` text, `#E9A83A` bright indicator): Warnings, ratings and stat accents.
- **Clay** (`#B4472F`): Destructive actions and error states, always paired with an icon or explicit text.
- **River Dust** (`#2F6B7A`): Informational badges, applied status, and info progress fills.
- **Sage** (`#DCE8D8`): Soft muted-green surface for quiet highlights.

### Neutral
- **Canvas** (`#F8F5ED`): Page background and inverse text on forest surfaces.
- **Panel** (`#FFFDF7`): Cards, inputs, dropdowns and primary content surfaces.
- **Raised** (`#F2EEE2`): Inset panels, icon chips, table headers and hover rows.
- **Overlay** (`#FFFEFB`): Dialogs and elevated overlays.
- **Line** (`#E3DCCB`, soft `#EDE7D9`): Hairline borders, section rules and dividers.
- **Ink** (`#172923`): Primary text and icons.
- **Muted** (`#5B6A61`): Secondary copy, captions and supporting labels.
- **Tertiary** (`#5F7065`): Metadata, placeholders and the legacy `faint` alias (kept readable).

### Named Rules

**The Token-First Rule.** Every color in product UI comes from the Tailwind tokens in `frontend/tailwind.config.js` or the CSS custom properties in `frontend/src/index.css`; raw Tailwind palette classes and one-off hex values are blocked by lint.

**The Coral-Text Rule.** Solid ember is for fills, dots and accents. When coral must be read as text on a light surface, use `ember-600` (`#A94833`), never default ember.

## Typography

**Display Font:** Fraunces (with Iowan Old Style / Palatino / Georgia fallbacks)  
**Body Font:** Inter (with Avenir Next / Avenir / Segoe UI / system UI fallbacks)

Fraunces carries editorial confidence in headlines, section openers and card titles; Inter keeps dense workspace tables, forms and metadata legible. Letter spacing tightens as display size grows, while eyebrows open up in uppercase for section labeling. Body copy uses balanced or pretty wrapping where it prevents orphans.

### Hierarchy
- **Display** (Fraunces 600, 4.5rem, 1.02 line-height, -0.022em tracking): Landing hero headline only; mobile hero steps down to `display-mobile` at 2.75rem.
- **Page Title** (Fraunces 600, 2.5rem, 1.08 line-height, -0.02em tracking; 2.25rem on mobile): Top-level `h1` for workspace, catalogue and auth pages.
- **Section Title** (Fraunces 600, 2rem, 1.15 line-height; 1.75rem small / 1.5rem mobile): Marketing section headings and major page sections.
- **Card Title** (Fraunces 600, 1.375rem, 1.25 line-height; 1.125rem mobile): Cards, dialogs, empty states and grouped panels.
- **Body** (Inter 400, 1rem, relaxed measure roughly 60–70 characters): Explanatory paragraphs and form copy; dense UI uses 0.875rem–0.95rem with relaxed leading.
- **Meta** (Inter 500, 0.8125rem, 1.25rem line-height): Nav links, captions, helper text, table metadata and badges.
- **Eyebrow** (Inter 600, 0.75rem uppercase, 0.16em tracking): Section kickers above serif headings.

## Layout

- **Containers:** Marketing pages center content in `max-w-7xl` (1280px) with `px-5` (20px) mobile and `px-8` (32px) from the `sm` breakpoint. The app shell navigation can stretch to 1600px with the same horizontal rhythm. Long-form copy stays within `max-w-xl` to `max-w-2xl`.
- **Breakpoints:** Tailwind defaults: `sm` 640px, `md` 768px, `lg` 1024px, `xl` 1280px, `2xl` 1536px. Mobile-first classes add columns at `sm`/`md`/`lg`; authenticated layouts add the branch sidebar at `lg` and keep a drawer below it.
- **Vertical rhythm:** Marketing sections use `py-20` (80px) to `py-24` (96px) with full-bleed hairline borders between them. Dashboard and admin sections group content at 4–8px inside a component and 20–32px between groups.
- **Grid patterns:** Editorial sections alternate copy and imagery in two-column asymmetric grids; card grids use 2–3 columns at medium/large widths; workspace pages favor a single reading column with an optional sticky side rail.
- **App shell:** A fixed 64px top navbar, optional branch sidebar, and an independently scrolling main region keep long dashboards navigable. Focus is sent to `#main-scroll` via the skip link.

## Elevation & Depth

Layered paper: surfaces step from canvas to panel to raised to overlay, with 1px hairline borders doing most of the separation and soft warm-ink shadows adding lift only where an element is genuinely interactive or floating.

**Shadow Vocabulary**
- **Soft** (`0 1px 2px rgba(23, 41, 35, 0.05), 0 12px 30px -24px rgba(23, 41, 35, 0.3)`): Default cards and primary buttons.
- **Lift** (`0 18px 40px -26px rgba(23, 41, 35, 0.4)`): Hovered interactive cards and floating hero badges.
- **Overlay** (`0 28px 64px -28px rgba(23, 41, 35, 0.45), 0 4px 12px -6px rgba(23, 41, 35, 0.12)`): Dialogs and overlays.
- **Panel** (`0 24px 48px -34px rgba(23, 41, 35, 0.35)`): Legacy alias for large editorial panels and product preview figures.

**The Hairline-First Rule.** Prefer a tonal surface change plus a `line` border over a heavier shadow; shadows carry an offset and soft blur, never a zero-offset colored halo.

## Shapes

Gently rounded, print-like rectangles: `rounded-small` (6px) for badges, `rounded-control` (8px) for buttons and inputs, `rounded-control-lg` (10px) for larger controls, `rounded-card` (0.9rem / ~14px) for cards and inset panels, `rounded-sheet` (20px) and `rounded-sheet-lg` (24px) for dialogs and hero media frames. Pills (`9999px`) are reserved for status dots, icon chips, nav pills and avatars.

Borders are 1px in `line` (often `/70` or `/80` for subtle rules); dashed borders mark empty states; focus uses a 2px forest outline with 2px offset. Icon chips and avatars are circular; cards and media frames share the same soft corner language.

## Components

**Buttons** — confident ink-green actions with a light paper secondary; pill-free rounded controls with 44px mobile touch targets settling to 40px on desktop. Primary: forest fill, cream text, soft shadow, hover `forest-dark`. Secondary: panel fill, 1px line border, ink text, hover raised surface + forest-tinted border. Accent: ember fill with `ember-950` text, hover `ember-600`. Danger: panel fill with clay border/text. Ghost/subtle variants use ink washes. All share `rounded-control`, 500 weight, micro transition, visible forest focus outline, `active:translate-y-px`, disabled at 55% opacity with no shadow, and an `aria-busy` spinner state.

**Inputs & Fields** — paper panels with a 1px line border, 44px minimum height, 8px radius, 16px horizontal padding and 10px vertical padding. Placeholder and helper text use `tertiary`; labels are 14px medium ink with optional/required annotations. Focus shifts the border to forest and adds the standard 2px outline; error state swaps the border to clay and renders an inline alert message with `aria-invalid`/`aria-describedby`.

**Cards & Data Panels** — `Card` default is panel surface + `line/80` border + `rounded-card` + soft shadow; `compact` drops the shadow for dense workspace panels; `highlight` adds a forest-tinted ring. Interactive cards lift by 2px on hover with a lift shadow and forest-tinted border. `DataCard` uses a ruled header (title/description/actions) over a padded body; `Metric` uses an uppercase muted eyebrow with a serif tabular value and optional icon chip in a raised circle.

**Badges & Status** — compact uppercase-free labels with 6px radius, 1px semantic border, soft tinted background and 11px medium text. Neutral sits on raised; success forest wash; warning brass wash; danger/error clay wash; info dust wash; accent ember wash with `ember-600` text. Status is never color-only: text labels accompany every tint.

**Navigation** — fixed 64px warm-canvas header with a bottom hairline and light backdrop blur; brand mark is a forest rounded square with a cream roof/house line and ember dot beside the Fraunces wordmark. Public links are muted meta text turning pill-highlighted on hover; current workspace links get a forest wash. The profile link shows an avatar and name; mobile uses a 44px menu button opening a panel drawer with 44px rows and Escape handling.

**Dialogs & Feedback** — `ConfirmDialog` is a centered/bottom-docked overlay on ink/40 with blur, `rounded-sheet`, line border and overlay shadow; actions stack mobile-first with cancel focused first and Escape cancellation unless loading. `Alert` uses semantic wash + matching border + leading icon and optional 44px dismiss; `EmptyState` uses dashed line border, circular icon chip, serif title and one action; `ErrorState` pairs clay icon chip with retry; `Skeleton` shimmers on a tonal raised bar; `Spinner` uses the standard icon with a loading label; `ProgressBar` is a 6px rounded track with forest/dust/ember fills and ARIA progress values.

**Brand** — compact house-in-a-square mark using `currentColor` + `canvas` + `ember` token classes, paired with the OneEdu wordmark ("One" ink, "Edu" forest). Keep the favicon and brand asset palette aligned with these tokens.

**Editorial Media** — real photography and product screenshots sit in `rounded-[1.4rem]`–`rounded-[1.6rem]` frames with 1px line borders and panel/lift shadows; warm color treatment and legible caption overlays (cream text on ink gradient) are preferred over decorative illustration.

## Do's and Don'ts

### Do:
- **Do** start every new UI surface from the tokens in `tailwind.config.js` / `index.css` and primitives in `src/components/ui.jsx` + `src/lib/styles.js`.
- **Do** use Fraunces 600 for headings and Inter for body, labels and data, keeping heading levels in the documented role scale.
- **Do** use forest green for primary actions, active navigation and focus; use `ember-600` when coral is used as text on light surfaces.
- **Do** keep 44px mobile touch targets, visible 2px forest focus outlines, semantic labels, reduced-motion support and WCAG 2.1 A/AA contrast.
- **Do** show real catalogue/API content only, with honest loading, empty, error and disabled states and no fabricated proof.
- **Do** prefer tonal layering and hairline borders before adding shadow; keep shadows soft, offset and low-opacity.

### Don't:
- **Don't** add raw Tailwind palette classes, one-off hex colors, or new pseudo-primitives when a shared component already exists.
- **Don't** use default ember as small text on paper, remove focus outlines, or rely on color alone to communicate status.
- **Don't** add glassmorphism, zero-offset colored halos, neon gradients, decorative grid-line fields, or arbitrary motion without reduced-motion handling.
- **Don't** invent metrics, testimonials, learner counts, course data, pricing claims or outcome statistics to fill a layout.
- **Don't** break the existing routes, payloads, auth flow, backend or data model while polishing the interface.
