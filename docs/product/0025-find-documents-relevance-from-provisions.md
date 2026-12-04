# 0025 — Find Documents relevance from extracted provisions

Status: accepted (amends 0009, 0010)
Date: 2026-12-04

## Problem

Relevance lines were generic ("regulates buildings") because they came from search snippets, not from the rule's text. Rules were also included only because their kind was on a list, not because the request needed them. Find Documents is a search engine for the Analyst, so each result should follow what this request asks for.

## Decision

- A Document Result's description (relevance) comes from passages read from the document's full text for the request's topic. It names the provision (Pasal, ayat or Bab) and says what it sets for the topic. It never says whether the Analyst's case complies. Amends [0009](0009-find-documents-by-jurisdiction-level.md): "found text" now means these passages.
- A document whose text was read and has no provision on the topic is left out, and the reason is listed with the rules not found.
- A document whose full text could not be read is still shown, with title, link, and a line saying the text could not be read.
- A needed level may end up empty. It then stays marked needed and says why it is empty. Amends [0010](0010-find-documents-scope-and-needed-levels.md), which required at least one Document Result per needed level.
- Personalization is per request: building type, activity and place from the request text. There are no Analyst profiles.

## Success

On the eval set, `relevance-grounded` passes when every relevance line names a provision found in its extracted text, or says the text could not be read.
