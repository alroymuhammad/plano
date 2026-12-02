# Glossary

Canonical product terms. Use them in UI, code, and docs, and avoid the listed synonyms.

## Cases

- **Case**: a development or permit request under analysis: what activity, by whom, where. _Avoid_: permit check, application, ticket.
- **Analyst**: the person running an Analysis Session. In the MVP, a planology student; later, a government reviewer or verifier. _Avoid_: user, reviewer (reserved for the later government role).
- **Purpose Prompt**: the opening free text where the Analyst says what they're analysing and why. Seeds an Analysis Session. _Avoid_: query, search.
- **Analysis Session**: the workspace for one Case: Case Details, Analysis Document (Analysis Draft), and optional Chat Threads. _Avoid_: project, conversation.
- **Chat Thread**: a saved, multi-turn AI Chat conversation owned by an Analyst (global across their workspace, not locked to one Analysis Document), which may optionally include the currently open Analysis Document as context. _Avoid_: chat session, conversation, history item.
- **Case Details**: the structured facts of a Case (activity, Area, zone, scale), used as the session title and header. _Avoid_: metadata, form.
- **Analysis Document**: an Analyst's editable document belonging 1-to-1 to an Analysis Session (labeled **Documents** in the UI). Holds the editable title and Analysis Draft content, distinct from a Library Document. _Avoid_: note, file, editor doc.
- **Analysis Draft**: the editable body of an Analysis Document: Applicable Provisions, what they say about the Case, conflicts, and the Analyst's own conclusion. _Avoid_: verdict, assessment, report.
- **Draft Template**: the format chosen for an Analysis Draft (e.g. permit header only, full analysis). _Avoid_: style, layout.

## Location

- **Area**: the location a Case or question refers to, at any level (city, kecamatan, kelurahan, planning unit, block, zone), as structured fields, free text, or both. _Avoid_: location, region, site.
- **Area Hierarchy**: city ⊇ kecamatan ⊇ kelurahan ⊇ planning unit. A document covering a parent Area covers its children. Surabaya only in the MVP. _Avoid_: gazetteer.

## Documents

- **Library**: an Analyst's own collection of Library Documents, shared across their sessions. _Avoid_: corpus, knowledge base.
- **Library Document**: an uploaded or imported regulatory/reference PDF stored in an Analyst's Library (backed by pages and Passages). Distinct from an Analysis Document. _Avoid_: source file, attachment.
- **Ingestion Status**: the processing state of a Library Document (`ingesting`, `ready`, `failed`, or `delete_failed` when a delete didn't finish). Only `ready` Library Documents can be searched or mentioned in AI Chat. _Avoid_: upload state, index status.
- **Library Citation**: a verifiable reference to a Passage from a Library Document (document title, page span, heading, and verbatim quote: the cited sentence, or the whole Passage) attached to an AI Chat answer. Only Passages the answer cites with an inline marker become Library Citations (products 0015, 0020). _Avoid_: footnote, reference chip.
- **Abstention**: AI Chat saying the evidence is missing (and suggesting search keywords or document titles, product 0019) instead of answering, when the Library Documents in scope don't support an answer. _Avoid_: refusal, fallback, "I don't know".
- **Find Documents**: finding candidate documents outside the Library, ranked by Source Credibility, and importing them only after confirmation. Formerly "Document Discovery". See [0009](0009-find-documents-by-jurisdiction-level.md). _Avoid_: Document Discovery, discovery, crawl, scrape.
- **Documents Result**: the list Find Documents returns, grouped by Jurisdiction Level. _Avoid_: search results, hits.
- **Document Result**: one item in a Documents Result: short title, description, links, Source Credibility, and Jurisdiction Level. Not in the Library until imported. _Avoid_: candidate, hit.
- **Jurisdiction Level**: the government level that issued a document: National, Province, or City. For a Surabaya Case, National → Jawa Timur → Surabaya. _Avoid_: tier (reserved for Document Tier), scope.
- **Source Credibility**: fixed ranking of origin: Official (JDIH portals, BPK, peraturan.go.id) > Government (other .go.id) > Open Web. Open Web is never verified. _Avoid_: trust score.
- **Document Status**: active, superseded, or revoked. Supersession is proposed only from explicit revoke/amend text, and the Analyst confirms it. _Avoid_: validity.
- **Recency**: how new a document is (effective date or year). Ranks documents and never marks one superseded on its own. _Avoid_: latest version.
- **Metadata Card**: the agent-filled, Analyst-confirmed record of a document's type, number and year, Area, period, effective date, status, and amends/supersedes links, each field backed by a quote. _Avoid_: document info.
- **Document Tier**: Tier 1 (RTRW, RDTR/Zonasi, RPJMD/RPJPD) is parsed, tuned, and evaluated; Tier 2 (sectoral, national, KLHS) is searchable only.
- **Applicable Provision**: a provision from an active document whose Area and period cover the Case. _Avoid_: rule, relevant chunk.
- **Passage**: a span of a Library document's text on known pages: what a search returns, what a citation quotes, and what is highlighted when the PDF opens. _Avoid_: chunk, snippet, hit.
- **Zoning Classification**: an activity's status in a zone: I (permitted), T (limited), B (conditional), X (prohibited). Quoted, never a verdict. _Avoid_: permission, approval.
- **Activity Mapping**: the link from a Case's activity and Area to a zone and activity row in a zoning regulation, shown so the Analyst can check it. _Avoid_: classification.
