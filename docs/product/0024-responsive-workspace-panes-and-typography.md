# 0024 — Responsive workspace panes, overlay drawers, and typography

Status: accepted; amends 0022, 0023
Date: 2026-12-04

## Problem

An Analyst working across screen sizes and realistic regulation titles hits three layout breakdowns:

1. **Fixed narrow sidebars on wide monitors**: Locking the left rail at `256px` and **AI Chat** at `320px` leaves excessive empty desk around the `794px` A4 sheet on 27-inch displays (`≥1536px` / `2560×1440`), squeezes **AI Chat** answers and tables, and pushes the document title and top-bar controls far apart when both sidebars are closed.
2. **Crushed editor on narrow screens**: Keeping both sidebars as inline flex siblings below `1024px` crushes `<main>` and collides top-bar controls. Gating the formatting toolbar on viewport `md:` instead of `<main>` container width causes toolbar collisions whenever docked panes narrow `<main>`.
3. **Sub-12px micro-copy and unbreakable list overflow**: `10px`–`11px` labels strain readability on 27-inch monitors, while long regulation titles and unbreakable URLs expand scroll containers horizontally and push row actions offscreen.

## Decision

- **Responsive docked defaults and drag-resizing (`≥1024px`)**:
  - `1024px–1535px`: left rail `256px`, **AI Chat** `320px` (preserves `≥858px` for the A4 sheet-on-desk on `1440px` laptops).
  - `1536px–2047px`: left rail `280px`, **AI Chat** `420px`.
  - `≥2048px`: left rail `304px`, **AI Chat** `520px`.
  - Docked panes are drag-resizable (`220px–400px` left, `300px–680px` right) while enforcing a `480px` minimum width for `<main>`. Shrinking the viewport clamps rendered widths dynamically without overwriting saved wide-screen preferences in `localStorage`; double-clicking a handle resets to the responsive default.
- **Overlay drawers (`<1024px`)**: Below `1024px`, the left rail and **AI Chat** open as mutually exclusive overlay drawers over `<main>` with a backdrop, `Esc` / click-outside dismissal, and focus restoration to the triggering button.
- **Top bar and both-sidebars-closed focus state**: Left and right expand toggles stay pinned to the outer edges of the top bar. When the desk is visible (`@container/main >= 858px`), the document title, save status, formatting toolbar, and Export stay in a centered, width-capped band above the `794px` A4 sheet. The formatting toolbar gates on `@container/main >= 640px`, not viewport `md:`.
- **Typography floor and wide-screen scaling**: No workspace text renders below `12px`. **AI Chat** prose and composer scale with chat pane width (`14px → 15px` at `≥400px` → `16px` at `≥480px`), and primary sidebar/top-bar labels step up at `≥1536px`.
- **Preserved invariants**: `0023`'s `858px` `@container/main` A4 sheet-on-desk rule, `0022`'s `40px / 22px / 16px` sheet export typography, and `794px` A4 sheet width remain unchanged.

## Success

At every viewport from `320px` to `2560px` — with both sidebars open, one open, or both closed — `<main>` stays unobstructed, all list row actions remain reachable with zero horizontal overflow, **AI Chat** and secondary metadata are comfortable to read on 27-inch displays, and custom pane widths persist across reloads without breaking smaller laptop screens.
