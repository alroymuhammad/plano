# 0023 — Document sheet framed by workspace width

Status: accepted; amends 0022; amended by 0024
Date: 2026-12-03

## Problem

The workspace has two sidebars (256px and 320px). On mid-size viewports, even past the `md` breakpoint, they leave `<main>` narrower than the 794px sheet, so the sheet overflows with no gutters.

## Decision

- The desk and the sheet show when the workspace `<main>` is at least 858px wide: the 794px sheet plus 32px gutters each side. The check is a container query on `<main>`, not the viewport `md:` breakpoint.
- Narrower than that, the page is white and full-bleed, with no forced A4 height.
- Print is unchanged.
- On screens below 1024px the sidebars start closed. Below 1280px the AI Chat panel starts closed. The page gets the room by default.

## Success

At every viewport width the sheet stays inside `<main>` with no horizontal overflow. The desk shows only when there is room for the sheet and its gutters.
