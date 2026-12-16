---
name: vynd
description: A single maker's workshop of small, focused tools.
colors:
  ink-black: "#08080a"
  paper-white: "#ededef"
  ash-grey: "#8b8b93"
  hairline: "#1f1f24"
  lift: "#111114"
  issue-error: "#f0726b"
  issue-warning: "#e3aa4f"
typography:
  display:
    fontFamily: "'Schibsted Grotesk', ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(3.5rem, 11vw, 6rem)"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.04em"
  stage-title:
    fontFamily: "'Schibsted Grotesk', ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.75rem, 9vw, 4.5rem)"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.04em"
  lede:
    fontFamily: "'Schibsted Grotesk', ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.5
  body:
    fontFamily: "'Schibsted Grotesk', ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "'Schibsted Grotesk', ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.5
  status:
    fontFamily: "'Schibsted Grotesk', ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.5
  mono:
    fontFamily: "'Fragment Mono', ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  focus: "6px"
  control: "8px"
  pill: "999px"
spacing:
  hair: "0.25rem"
  xs: "0.375rem"
  sm: "0.5rem"
  md: "0.75rem"
  lg: "1rem"
  xl: "1.5rem"
  2xl: "2rem"
  3xl: "2.5rem"
components:
  project-link:
    textColor: "{colors.ash-grey}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "0.5rem 0.75rem"
  project-link-hover:
    backgroundColor: "{colors.lift}"
    textColor: "{colors.paper-white}"
  project-link-active:
    backgroundColor: "{colors.hairline}"
  back-link:
    textColor: "{colors.ash-grey}"
    typography: "{typography.label}"
  back-link-hover:
    textColor: "{colors.paper-white}"
  status-pill:
    textColor: "{colors.ash-grey}"
    typography: "{typography.status}"
    rounded: "{rounded.pill}"
    padding: "0.375rem 0.75rem"
---

# Design System: vynd

## Overview

**Creative North Star: "The Quiet Doorway"**

vynd is the category standard played straight: a black page, the name, the tools. The home page is a doorway, not a destination, so the system spends nothing on spectacle and everything on precision: tight display tracking, a single grey for everything secondary, hairline borders, and one soft entrance. The craft bar is rauno.me and linear.app, where restraint is legible as care rather than absence.

The world refuses every flourish. No gradients, no grain, no glow, no serif theatre, no colour accent. Off-white on near-black carries all meaning; hierarchy comes from size, weight and the step down to grey, never from hue. Every surface shares the home page's look: one centred stack on a black stage.

**Key Characteristics:**
- Near-black ground, off-white type, one muted grey, one hairline.
- Schibsted Grotesk for all words; Fragment Mono only for paths.
- Thin 1.5px stroke SVG arrows as the only iconography.
- Motion is one staggered blurred rise on entry and small eased hover shifts; all of it switches off under reduced motion.
- Every page is a full-height, centred single column.

## Colors

A monochrome dark palette with a faint cool cast; no hue is ever used to signal.

### Neutral
- **Ink Black** (#08080a): The page ground everywhere, including `html`, `body`, scrollbar track and the `theme-color` meta. Also the favicon tile.
- **Paper White** (#ededef): Primary text, the wordmark and page titles, focus rings, text selection background and the favicon glyph.
- **Ash Grey** (#8b8b93): All secondary text: project paths, ledes, the back link at rest, the status pill and its dot.
- **Hairline** (#1f1f24): One-pixel borders (the status pill), the pressed fill of a project link, and the scrollbar thumb.
- **Lift** (#111114): The single raised tone: the hover/focus fill behind a project link or button, and the fill of controls and inset panels.

### Issue colours (tool reports only)
- **Issue Red** (#f0726b): Error marks in a tool report (vpk check): the error glyph, error counts, and a tinted border and 5% wash on error groups.
- **Issue Amber** (#e3aa4f): Warning marks in the same places, with a 4% wash.

These two never colour paragraphs, controls, links or decoration, and always travel with a shape (octagon for errors, triangle for warnings) and a label, so they never carry meaning alone.

### Named Rules
**The No-Accent Rule.** There is no brand colour. Interactive emphasis is a shift from Ash Grey to Paper White, optionally with a Lift fill; focus rings and selection use Paper White. Status is shown in Ash Grey, never in a signal colour. The one exception is a tool report flagging problems, which uses Issue Red and Issue Amber on issue marks only.

**The One-Grey Rule.** Secondary text uses Ash Grey and nothing else; do not introduce intermediate greys for tertiary text.

## Typography

**Sans Font:** Schibsted Grotesk (variable 400 to 900, self-hosted woff2, with `ui-sans-serif, system-ui, sans-serif` fallback). A grotesk with enough character at weight 600 to carry the wordmark alone, and calm at 15px for lists.
**Mono Font:** Fragment Mono 400 (self-hosted, `ui-monospace, monospace` fallback). Used only for URL paths such as `/vpk-check`.

Body text is antialiased with `text-rendering: optimizeLegibility`.

### Hierarchy
- **Display** (600, clamp 3.5rem to 6rem, line-height 1, -0.04em): The "vynd" wordmark on the home page, nowhere else.
- **Stage Title** (600, clamp 2.75rem to 4.5rem, line-height 1, -0.04em, balanced wrap): The title of a stage page (a project page or the 404). One step below Display with the same tracking, so the stage reads as a sibling of home.
- **Lede** (400, 1.0625rem, Ash Grey, max 36ch, balanced wrap): The one-sentence description under a stage title.
- **Body** (400, 15px, line-height 1.5): Default text, the project link row.
- **Label** (500, 15px): Project names and the back link; weight 500 is how a name stands out from its grey path.
- **Status** (500, 13px, Ash Grey): Text inside the status pill.
- **Mono** (400, 13px): Paths beside project names and file paths in tool reports; 12px for secondary paths under a report item.
- **Tool scale** (fixed rem, only inside a tool once it has a result): page title 2.25rem/600, verdict line clamp(1.625rem, 4vw, 2rem)/600 at -0.025em, section title 1.25rem/600 at -0.015em; everything else sits on the 15px and 13px steps.

### Named Rules
**The Lowercase Name Rule.** "vynd" is always lowercase, in the wordmark, the back link and page titles.

**The Paths-Only Mono Rule.** Fragment Mono appears only for literal paths or code-like values, never for labels or decoration.

## Layout

Two layouts, both full-height (`100dvh`) flex columns centred both ways, with the group nudged above centre by 6vh of bottom padding (padding 2rem 1rem 6vh).

- **Home:** the wordmark and the project list, separated by 2.5rem. The list is a three-column grid (name, path, arrow) whose rows share columns through `subgrid`, so names, paths and arrows align as projects are added; rows are 0.25rem apart.
- **Tool report:** once a tool has something to show (vpk check while working and with a result), the page leaves the centred stage for a top-anchored, left-aligned column (max 50rem, 6.5rem from the top) under a 2.25rem title. Sections sit 3rem apart, each opened by a title row over a Hairline rule.
- **Stage:** used by every page that is not home (unbuilt project pages via the ComingSoon component, and the 404). Centre-aligned text, stage title then a body group 1.5rem below it; inside the body, the lede and the status pill sit 1rem apart. The back link is pinned top-left, outside the centred stack (top 2rem, left clamp(1rem, 4vw, 2.5rem)).

Side gutter is 1rem at minimum; type scales fluidly with `clamp()` rather than breakpoints.

## Elevation & Depth

Flat. There are no shadows anywhere. Depth is tonal only: a project link on hover sits on Lift (#111114) against Ink Black, and outlined elements use a 1px Hairline border.

### Named Rules
**The No-Shadow Rule.** Never add `box-shadow` or glow; if something must read as separate, give it a Hairline border or the Lift fill.

## Shapes

Gently rounded, small radii on rectangles: 6px on focus outlines, 8px on interactive rows (project links). Small status elements are fully round: the status pill (999px) and its 6px dot (50%). Borders are always 1px Hairline. The favicon tile uses a soft square (14 of 64). Icons are 14px SVG arrows drawn on a 16-unit grid with a 1.5px round-capped, round-joined stroke in `currentColor`; the left arrow is the right arrow mirrored.

## Components

### Project Link (signature)
The primary action of the site: a quiet row that wakes on hover.
- **Shape:** a subgrid row spanning the list's three columns, baseline-aligned, 0.75rem column gap, padding 0.5rem 0.75rem, 8px radius.
- **Content:** name in Label (Paper White), path in Mono (Ash Grey), then a 14px right arrow, always visible.
- **Rest:** row text Ash Grey, no fill.
- **Hover / focus-visible:** Lift fill, text Paper White (0.2s); the arrow nudges 3px right (0.3s).
- **Active:** Hairline fill.
- **Focus:** global 1.5px Paper White outline, 4px offset, 6px radius.

### Back Link
Returns to the home page from every stage page.
- Inline-flex, 0.375rem gap, left arrow then "vynd" in Label weight, Ash Grey at rest. Pinned top-left on the stage.
- **Hover / focus-visible:** text Paper White (0.2s); the arrow nudges 3px left (0.3s).

### Issue Group
A tool report's block for one kind of problem.
- 1px border and faint wash in its issue colour, 8px radius, padding 1rem 1.125rem.
- Head: issue glyph, Label title, Ash Grey count, optional size on the right. Then a grey summary, a grey fix line, and Hairline-separated items with the folder in Ash Grey and the file name in Paper White (Mono).
- Lists over six items collapse behind a "Show all" text button.

### Issue Tooltip
Explains an issue mark in the file tree, on hover, keyboard focus or tap.
- Lift fill, 1px Hairline border, 8px radius, padding 0.625rem 0.75rem, at most 20rem wide. No arrow, no shadow.
- One entry per kind of problem, errors first, split by Hairlines: issue glyph, 13px Label title in Paper White, Ash Grey explanation, then up to three asset or event names in 12px Mono.
- Sits 4px above the mark, or below when there is no room. Enters with `enter` at 0.2s.

### Status Pill
A quiet, static statement of a page's state (currently "Not built yet").
- Inline-flex, 0.5rem gap, padding 0.375rem 0.75rem, 1px Hairline border, fully round (999px).
- A 6px Ash Grey dot, then Status text in Ash Grey.
- No hover, no animation: it is information, not a control.

### Motion
One easing curve, `cubic-bezier(0.16, 1, 0.3, 1)` (ease-out), and one entry keyframe, `enter`: from opacity 0, 4px blur and 4px down, over 0.45s: a snappy settle, not a reveal. Each page staggers it in reading order at 0.06s steps: on home, wordmark at 0s and project list at 0.06s; on a stage, title at 0s, body at 0.06s, back link at 0.12s. Under `prefers-reduced-motion: reduce` all animation and transition is removed.

## Do's and Don'ts

### Do:
- **Do** keep the ground Ink Black (#08080a) and the type Paper White (#ededef) on every surface.
- **Do** use Ash Grey (#8b8b93) for every secondary line and let weight 500 lift names above it.
- **Do** build every non-home page on the stage: centred title, lede and status, back link pinned top-left.
- **Do** draw icons as 1.5px stroke SVG in `currentColor`, 14px.
- **Do** use the single ease-out curve (cubic-bezier(0.16, 1, 0.3, 1)) and the one `enter` keyframe (0.45s), staggered at 0.06s.
- **Do** honour `prefers-reduced-motion` by removing motion entirely.
- **Do** write "vynd" in lowercase.

### Don't:
- **Don't** introduce a colour accent, gradient, grain or glow, including for status. The only exception is Issue Red and Issue Amber on a tool report's issue marks.
- **Don't** add `box-shadow`; use a Hairline border or the Lift fill.
- **Don't** use a serif or a second display face; Schibsted Grotesk carries all words.
- **Don't** use Fragment Mono for anything but paths and code-like values.
- **Don't** add anything to the home page beyond the wordmark and project links.
- **Don't** animate the status pill or its dot; the only motion is the entry rise and hover shifts.
