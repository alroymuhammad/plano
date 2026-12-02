import { Separator } from '@plano/ui/components/separator'
import { Toggle } from '@plano/ui/components/toggle'
import type { Editor } from '@tiptap/react'
import { useEditorState } from '@tiptap/react'

type Chain = ReturnType<Editor['chain']>

/** Focuses the editor synchronously, so typing continues straight after a toolbar click. */
function runCommand(editor: Editor, command: (chain: Chain) => Chain) {
  editor.view.focus()
  command(editor.chain()).run()
}

export function DocumentToolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      subheading: editor.isActive('heading', { level: 2 }),
      body: !editor.isActive('heading'),
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      bulletList: editor.isActive('bulletList'),
      orderedList: editor.isActive('orderedList'),
      canBold: editor.can().toggleBold(),
      canItalic: editor.can().toggleItalic(),
      canBulletList: editor.can().toggleBulletList(),
      canOrderedList: editor.can().toggleOrderedList(),
    }),
  })

  return (
    <div
      role="toolbar"
      aria-label="Document formatting"
      className="flex items-center gap-1 pb-3 print:hidden"
    >
      <Toggle
        aria-label="Subheading"
        pressed={state.subheading}
        onClick={() => runCommand(editor, (chain) => chain.setHeading({ level: 2 }))}
        className="h-8 px-2 text-xs"
      >
        Subheading
      </Toggle>
      <Toggle
        aria-label="Body"
        pressed={state.body}
        onClick={() => runCommand(editor, (chain) => chain.setParagraph())}
        className="h-8 px-2 text-xs"
      >
        Body
      </Toggle>
      <Separator orientation="vertical" className="mx-1 h-5 bg-[#D6E0EA]" />
      <Toggle
        aria-label="Bold"
        pressed={state.bold}
        disabled={!state.canBold}
        onClick={() => runCommand(editor, (chain) => chain.toggleBold())}
        className="size-8 font-bold"
      >
        B
      </Toggle>
      <Toggle
        aria-label="Italic"
        pressed={state.italic}
        disabled={!state.canItalic}
        onClick={() => runCommand(editor, (chain) => chain.toggleItalic())}
        className="size-8 italic"
      >
        I
      </Toggle>
      <Separator orientation="vertical" className="mx-1 h-5 bg-[#D6E0EA]" />
      <Toggle
        aria-label="Bullet list"
        pressed={state.bulletList}
        disabled={!state.canBulletList}
        onClick={() => runCommand(editor, (chain) => chain.toggleBulletList())}
        className="size-8"
      >
        •
      </Toggle>
      <Toggle
        aria-label="Numbered list"
        pressed={state.orderedList}
        disabled={!state.canOrderedList}
        onClick={() => runCommand(editor, (chain) => chain.toggleOrderedList())}
        className="size-8"
      >
        1.
      </Toggle>
    </div>
  )
}
