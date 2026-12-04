import '../../../lib/test-dom'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import type { Editor } from '@tiptap/react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DocumentEditor } from './document-editor'

type Props = {
  content: string
  onContentChange?: ContentChange
}

type ContentChange = ReturnType<typeof mock.fn<(value: string) => void>>

function renderEditor({ content, onContentChange = mock.fn<(value: string) => void>() }: Props) {
  let editor: Editor | null = null
  const view = render(
    <DocumentEditor
      title="Zoning memo"
      content={content}
      hint="Changes save automatically"
      onTitleChange={() => {}}
      onTitleCommit={() => {}}
      onTitleFocusChange={() => {}}
      onContentChange={onContentChange}
      onEditor={(next) => {
        editor = next
      }}
    />,
  )

  function current(): Editor {
    assert.ok(editor, 'editor is mounted')

    return editor
  }

  return { ...view, editor: current, onContentChange }
}

function headingLevels() {
  return screen.getAllByRole('heading').map((heading) => heading.tagName)
}

describe('DocumentEditor styles', () => {
  afterEach(cleanup)

  it('allows only the Markdown formatting the page offers', () => {
    const { editor } = renderEditor({ content: '## Scope\n\nBody text.' })

    assert.deepEqual(Object.keys(editor().schema.nodes).sort(), [
      'bulletList',
      'doc',
      'heading',
      'listItem',
      'orderedList',
      'paragraph',
      'text',
    ])
    assert.deepEqual(Object.keys(editor().schema.marks).sort(), ['bold', 'italic'])
  })

  it('loads existing Markdown text unchanged', () => {
    const content = '## Scope\n\nFirst paragraph.\n\n- one\n- two'
    const { editor, onContentChange } = renderEditor({ content })

    assert.equal(editor().getMarkdown().trimEnd(), content)
    assert.equal(onContentChange.mock.callCount(), 0)
  })

  it('emits Markdown when the text changes', () => {
    const { editor, onContentChange } = renderEditor({ content: 'Start' })

    editor().chain().focus('end').insertContent(' more').run()

    assert.equal(onContentChange.mock.calls.at(-1)?.arguments[0], 'Start more')
  })

  it('counts words from the text, not the Markdown symbols', () => {
    renderEditor({ content: '## Scope\n\n- one two\n- three' })

    assert.ok(screen.getByText('4 words'))
  })
})

describe('DocumentEditor heading normalisation', () => {
  afterEach(cleanup)

  it('loads other heading levels as Subheading without emitting a change', () => {
    const { editor, onContentChange } = renderEditor({ content: '# Title\n\n### Sub\n\nBody' })

    assert.deepEqual(headingLevels(), ['H2', 'H2'])
    assert.equal(editor().getMarkdown().trimEnd(), '## Title\n\n## Sub\n\nBody')
    assert.equal(onContentChange.mock.callCount(), 0)
  })

  it('turns pasted HTML headings into Subheading', () => {
    const { editor } = renderEditor({ content: '' })

    editor().view.pasteHTML('<h1>Big</h1><h3>Small</h3><p>Body</p>')

    assert.deepEqual(headingLevels(), ['H2', 'H2'])
    assert.equal(editor().getMarkdown().trimEnd(), '## Big\n\n## Small\n\nBody')
  })

  it('turns pasted Markdown headings into Subheading', () => {
    const { editor } = renderEditor({ content: '' })

    editor().view.pasteText('# Plain heading')

    assert.deepEqual(headingLevels(), ['H2'])
    assert.equal(editor().getMarkdown().trimEnd(), '## Plain heading')
  })
})

describe('DocumentEditor inline code', () => {
  afterEach(cleanup)

  it('keeps inline code text as plain text when loading Markdown', () => {
    const { editor } = renderEditor({
      content:
        'In the uploaded regulation (Library document `2025perda3578003`), see the stored title `2025perda3578003`.',
    })

    assert.equal(
      editor().getText(),
      'In the uploaded regulation (Library document 2025perda3578003), see the stored title 2025perda3578003.',
    )
  })

  it('keeps inline code text as plain text when pasted', () => {
    const { editor } = renderEditor({ content: '' })

    editor().view.pasteText('Stored title `set_a_b`.')

    assert.equal(editor().getText(), 'Stored title set_a_b.')
  })
})

describe('DocumentEditor downgrades Markdown it cannot show', () => {
  afterEach(cleanup)

  function textOf(content: string) {
    const { editor } = renderEditor({ content })

    return editor().getText()
  }

  it('keeps the words of inline code', () => {
    assert.equal(textOf('Use `code` here.'), 'Use code here.')
  })

  it('keeps each line of a fenced code block as paragraph text', () => {
    const text = textOf('Before.\n\n```\nline one\nline two\n```\n\nAfter.')

    assert.ok(text.includes('line one'), text)
    assert.ok(text.includes('line two'), text)
    assert.ok(text.includes('After.'), text)
  })

  it('keeps the cell text of a table', () => {
    const text = textOf('| Name | Size |\n| --- | --- |\n| Alpha | 4 |')

    assert.ok(text.includes('Name'), text)
    assert.ok(text.includes('Alpha'), text)
    assert.ok(text.includes('4'), text)
  })

  it('keeps the paragraphs on either side of a horizontal rule', () => {
    assert.equal(
      textOf('Before paragraph.\n\n---\n\nAfter paragraph.'),
      'Before paragraph.\n\nAfter paragraph.',
    )
  })

  it('keeps the label of a link', () => {
    assert.equal(
      textOf('See [the regulation](https://example.com/perda) for scope.'),
      'See the regulation for scope.',
    )
  })

  it('keeps the text of a block quote', () => {
    assert.ok(textOf('> Quoted text here.').includes('Quoted text here.'))
  })

  it('keeps the text of strikethrough', () => {
    assert.equal(textOf('This ~~old~~ new.'), 'This old new.')
  })
})

describe('DocumentEditor external append', () => {
  afterEach(cleanup)

  it('re-syncs an appended block without moving the cursor or losing undo', () => {
    const { editor, rerender, onContentChange } = renderEditor({ content: 'First paragraph.' })

    editor().chain().setTextSelection(6).insertContent('X').run()

    const typed = editor().getMarkdown().trimEnd()
    const cursor = editor().state.selection.from

    rerender(
      <DocumentEditor
        title="Zoning memo"
        content={`${typed}\n\n### Added`}
        hint="Changes save automatically"
        onTitleChange={() => {}}
        onTitleCommit={() => {}}
        onTitleFocusChange={() => {}}
        onContentChange={onContentChange}
        onEditor={() => {}}
      />,
    )

    assert.equal(editor().state.selection.from, cursor)
    assert.deepEqual(headingLevels(), ['H2'])
    assert.equal(onContentChange.mock.calls.at(-1)?.arguments[0], 'FirstX paragraph.\n\n## Added')

    editor().commands.undo()

    assert.equal(editor().getMarkdown().trimEnd(), 'First paragraph.\n\n## Added')
  })
})

describe('DocumentEditor typing before an external append', () => {
  afterEach(cleanup)

  it('keeps the cursor in the typed paragraph when a trailing space and empty paragraph are present', () => {
    const { editor, rerender, onContentChange } = renderEditor({ content: 'First paragraph.' })

    editor().chain().focus('end').insertContent(' ').run()
    editor().chain().focus('end').splitBlock().run()

    const typed = onContentChange.mock.calls.at(-1)?.arguments[0] ?? ''
    const callsBefore = onContentChange.mock.callCount()

    rerender(
      <DocumentEditor
        title="Zoning memo"
        content={`${typed}\n\n### Added`}
        hint="Changes save automatically"
        onTitleChange={() => {}}
        onTitleCommit={() => {}}
        onTitleFocusChange={() => {}}
        onContentChange={onContentChange}
        onEditor={() => {}}
      />,
    )

    const { selection, doc } = editor().state

    assert.equal(selection.$from.parent.type.name, 'paragraph')
    assert.equal(selection.$from.parent.content.size, 0)
    assert.equal(selection.from, doc.content.size - 1)
    assert.ok(onContentChange.mock.callCount() - callsBefore <= 1)
  })
})

describe('DocumentEditor text display', () => {
  afterEach(cleanup)

  function editorClasses() {
    return screen.getByLabelText('Document content').className.split(/\s+/)
  }

  it('gives print black text and Subheading spacing as separate classes', () => {
    renderEditor({ content: 'Body text.' })

    assert.ok(editorClasses().includes('print:text-black'))
    assert.ok(editorClasses().includes('[&_h2]:mb-3'))
  })

  it('shows a single newline from a plain-text document on its own line', () => {
    const content = 'First line\nSecond line'
    const { editor, onContentChange } = renderEditor({ content })

    assert.ok(editorClasses().includes('whitespace-pre-wrap'))
    assert.equal(editor().getMarkdown().trimEnd(), content)
    assert.equal(onContentChange.mock.callCount(), 0)
  })
})

describe('DocumentEditor title field', () => {
  afterEach(cleanup)

  function renderTitle(title: string) {
    return render(
      <DocumentEditor
        title={title}
        content=""
        hint="Changes save automatically"
        onTitleChange={() => {}}
        onTitleCommit={() => {}}
        onTitleFocusChange={() => {}}
        onContentChange={() => {}}
        onEditor={() => {}}
      />,
    )
  }

  it('prints Untitled in place of an empty title, and the title otherwise', () => {
    const { unmount } = renderTitle('')

    assert.ok(screen.getByText('Untitled', { selector: 'p' }))
    assert.ok(
      screen.getByRole('textbox', { name: 'Document title' }).className.includes('print:hidden'),
    )
    unmount()

    renderTitle('Zoning memo')

    assert.ok(screen.getByText('Zoning memo', { selector: 'p' }))
    assert.equal(screen.queryByText('Untitled', { selector: 'p' }), null)
  })

  it('sizes the title field to its text, so a long title grows instead of scrolling', () => {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight')

    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
      configurable: true,
      get: () => 120,
    })

    try {
      renderTitle('A very long title')
    } finally {
      if (descriptor) {
        Object.defineProperty(HTMLElement.prototype, 'scrollHeight', descriptor)
      }
    }

    assert.equal(screen.getByRole('textbox', { name: 'Document title' }).style.height, '120px')
  })
})

describe('DocumentEditor desk and sheet', () => {
  afterEach(cleanup)

  it('draws the desk and sheet on the main container width, not the viewport', () => {
    renderEditor({ content: 'Body text.' })

    const sheet = screen.getByRole('textbox', { name: 'Document title' }).parentElement
    const desk = sheet?.parentElement
    const deskClasses = desk?.className.split(/\s+/) ?? []
    const sheetClasses = sheet?.className.split(/\s+/) ?? []

    assert.ok(deskClasses.includes('@min-[858px]/main:bg-[#F3F5F8]'))
    assert.ok(deskClasses.includes('@min-[858px]/main:pt-10'))
    assert.ok(sheetClasses.includes('@min-[858px]/main:max-w-[794px]'))
    assert.ok(sheetClasses.includes('@min-[858px]/main:min-h-[1123px]'))
    assert.ok(sheetClasses.includes('@min-[858px]/main:px-[76px]'))
    assert.equal(
      [...deskClasses, ...sheetClasses].filter((name) => name.startsWith('md:')).length,
      0,
    )
  })
})

describe('DocumentEditor title Enter before the editor is ready', () => {
  afterEach(cleanup)

  it('focuses the content once the editor is created, when Enter came first', async () => {
    let pressed = false

    render(
      <DocumentEditor
        title="Zoning memo"
        content="Body text."
        hint="Changes save automatically"
        onTitleChange={() => {}}
        onTitleCommit={() => {}}
        onTitleFocusChange={() => {}}
        onContentChange={() => {}}
        onEditor={(editor) => {
          if (editor === null && !pressed) {
            pressed = true
            fireEvent.keyDown(screen.getByRole('textbox', { name: 'Document title' }), {
              key: 'Enter',
            })
          }
        }}
      />,
    )

    await act(async () => {})

    assert.equal(document.activeElement === screen.getByLabelText('Document content'), true)
  })
})

describe('DocumentEditor page', () => {
  afterEach(cleanup)

  function renderPage(
    onTitleFocusChange = mock.fn<(focused: boolean) => void>(),
    onTitleCommit = mock.fn(() => {}),
  ) {
    render(
      <DocumentEditor
        title="Zoning memo"
        content="## Scope\n\nBody text."
        hint="Changes save automatically"
        onTitleChange={() => {}}
        onTitleCommit={onTitleCommit}
        onTitleFocusChange={onTitleFocusChange}
        onContentChange={() => {}}
        onEditor={() => {}}
      />,
    )

    return { onTitleFocusChange, onTitleCommit }
  }

  it('shows only the page: the title and the content, with no toolbar, export, or kicker', () => {
    renderPage()

    assert.equal(screen.queryByRole('toolbar'), null)
    assert.equal(screen.queryByRole('button', { name: 'Export' }), null)
    assert.equal(screen.queryByText('Document'), null)
  })

  it('reports title focus and blur so the top bar can step back', () => {
    const { onTitleFocusChange } = renderPage()
    const title = screen.getByRole('textbox', { name: 'Document title' })

    fireEvent.focus(title)
    fireEvent.blur(title)

    assert.deepEqual(
      onTitleFocusChange.mock.calls.map((call) => call.arguments[0]),
      [true, false],
    )
  })

  it('sets Title, Subheading and Normal text at three clearly different sizes', () => {
    renderPage()

    const titleClasses = screen.getByRole('textbox', { name: 'Document title' }).className
    const contentClasses = screen.getByLabelText('Document content').className.split(/\s+/)

    assert.ok(titleClasses.includes('text-[40px]'))
    assert.ok(contentClasses.includes('text-[16px]'))
    assert.ok(contentClasses.includes('[&_h2]:text-[22px]'))
  })

  it('keeps the title a textarea at 40px, with no Input size override that would shrink it', () => {
    renderPage()

    const title = screen.getByRole('textbox', { name: 'Document title' })
    const classes = title.className.split(/\s+/)

    assert.equal(title.tagName, 'TEXTAREA')
    assert.ok(classes.includes('text-[40px]'))
    assert.ok(!classes.includes('text-sm'))
    assert.ok(!classes.includes('md:text-sm'))
  })

  it('commits the title on Enter without inserting a newline, and moves focus to the content', async () => {
    const { onTitleCommit } = renderPage()
    const title = screen.getByRole('textbox', { name: 'Document title' })
    const content = screen.getByLabelText('Document content')

    title.focus()

    assert.equal(fireEvent.keyDown(title, { key: 'Enter' }), false)
    assert.ok(onTitleCommit.mock.callCount() >= 1)
    await waitFor(() => assert.equal(document.activeElement === content, true))
  })
})

describe('DocumentEditor overflow and word count', () => {
  afterEach(cleanup)

  it('wraps unbreakable URLs in editor prose and keeps min-w-0 along the flex chain', () => {
    const longUrl =
      'https://peraturan.bpk.go.id/Download/123456789/VeryLongUnbreakableRegulatoryDocumentFilenameWithoutAnySpacesOrHyphens.pdf'
    renderEditor({ content: longUrl })

    const content = screen.getByLabelText('Document content')
    const contentClasses = content.className.split(/\s+/)
    const editorHost = content.parentElement
    const editorWrapper = editorHost?.parentElement
    const sheet = editorWrapper?.parentElement
    const desk = sheet?.parentElement

    assert.ok(contentClasses.includes('wrap-anywhere'))
    assert.ok(contentClasses.includes('min-w-0'))
    assert.ok(editorHost?.className.split(/\s+/).includes('min-w-0'))
    assert.ok(editorWrapper?.className.split(/\s+/).includes('min-w-0'))
    assert.ok(sheet?.className.split(/\s+/).includes('min-w-0'))
    assert.ok(desk?.className.split(/\s+/).includes('min-w-0'))
  })

  it('formats word counts with locale thousands separators and tabular-nums', () => {
    const content = Array.from({ length: 1284 }, () => 'word').join(' ')

    renderEditor({ content })

    const wordCount = screen.getByText('1,284 words')

    assert.ok(wordCount.className.split(/\s+/).includes('tabular-nums'))
  })
})
