import '../../../lib/test-dom'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import type { Editor } from '@tiptap/react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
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
