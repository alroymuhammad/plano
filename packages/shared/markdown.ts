const ATX_HEADING_LINE = /^( {0,3})#{1,6}(?=\s)/gm

/** Rewrites every ATX heading line to level 2, so a heading of any level becomes a Subheading. */
export function subheadingMarkdown(markdown: string): string {
  return markdown.replace(ATX_HEADING_LINE, '$1##')
}
