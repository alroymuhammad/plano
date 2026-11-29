# 0013 — Find Documents sidebar panel

Status: accepted
Date: 2026-11-29

## Problem

An Analyst drafting an **Analysis Document** needs to find relevant Surabaya regulatory documents without leaving their workspace, inspect each **Document Result** by **Jurisdiction Level** and **Source Credibility**, and open or download PDFs for later upload into their **Library** as **Library Documents**. [0009](0009-find-documents-by-jurisdiction-level.md) and [0010](0010-find-documents-scope-and-needed-levels.md) defined the Find Documents pipeline contract but left API and UI out of scope, while [0012](0012-documents-workspace.md) established the in-sidebar drill-down pattern (`< Documents`).

## Decision

Wire **Find Documents** into the left workspace sidebar as a fixed-width (`w-64`) in-sidebar drill-down (`< Find Documents`), keeping the active **Analysis Document** open in the center pane and **AI Chat** on the right:

- **Submit-once search with live generating feedback**: The Analyst types a prompt and submits explicitly (Enter or submit button; validated at the field for non-empty trimmed text up to 500 characters). Submitting while a run is active aborts the previous run via `AbortSignal` and starts the new one, with an explicit **Stop** control. The API (`POST /find-documents`) streams live pipeline stage transitions (`scope`, `clarify`, `plan`, `queries`, `search`, `answer`) over SSE to drive a compact generating indicator, then presents the complete **Documents Result** at once.
- **Ephemeral results, saved recent keywords**: Results stay alive in workspace state while switching sidebar panels or Analysis Documents, and reset on explicit clear or full page reload. Only the submitted keyword prompts are saved in browser `localStorage` as clickable recent searches (deduplicated, newest first, removable).
- **Flat card feed with Jurisdiction Level filter**: Amends [0009](0009-find-documents-by-jurisdiction-level.md)'s UI grouping inside the narrow fixed `w-64` sidebar to a flat feed with **Jurisdiction Level** filter tabs (`All`, `National`, `Province`, `City`). Within the feed, cards are ordered by **Source Credibility** (`Official` > `Government` > `Open Web`) derived deterministically from the URL host (`peraturan.go.id`, `peraturan.bpk.go.id`, `jdih.*` / `*.jdih.*` → **Official**; other `*.go.id` → **Government**; everything else → **Open Web**, never styled as verified).
- **Explicit void states**: Empty (Surabaya scope prompt + recent searches), Loading (live generating state + Stop), Out of scope (agent's one-sentence reply), Partial (`notFound` rules notice, per-level `reason` from [0010](0010-find-documents-scope-and-needed-levels.md) when a filtered level has no documents, and omitting unavailable links), Error (plain-language message + Try again), and Denied (authenticated route edge + `401`).
- **External open/download only**: Each **Document Result** provides direct external links (`target="_blank" rel="noopener noreferrer"`) for **Download PDF** (`pdfUrl`) and **Open source** (`url`) when present. Import to **Library** and **Metadata Card** confirmation remain out of scope for this step.

## Success

An Analyst opens **Find Documents** in the left sidebar, submits a Surabaya permit/planning query, sees live stage progress while the workflow runs, filters the returned **Documents Result** by Jurisdiction Level with Official sources ranked first, and opens or downloads the PDF without losing their open Analysis Document.
