const ATX_HEADING_LINE = /^( {0,3})#{1,6}(?=\s|$)/
const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})(.*)$/

/**
 * Rewrites every ATX heading line to level 2, so a heading of any level becomes a Subheading.
 * Lines inside a fenced code block (``` or ~~~) are left as they are.
 */
export function subheadingMarkdown(markdown: string): string {
  let openFence = ''

  return markdown
    .split('\n')
    .map((line) => {
      const fence = FENCE_LINE.exec(line)

      if (openFence) {
        if (
          fence &&
          fence[1][0] === openFence[0] &&
          fence[1].length >= openFence.length &&
          fence[2].trim() === ''
        ) {
          openFence = ''
        }

        return line
      }

      if (fence) {
        openFence = fence[1]

        return line
      }

      return line.replace(ATX_HEADING_LINE, '$1##')
    })
    .join('\n')
}
