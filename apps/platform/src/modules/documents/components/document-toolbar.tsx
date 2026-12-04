import { Separator } from '@plano/ui/components/separator'
import { Toggle } from '@plano/ui/components/toggle'
import type { Editor } from '@tiptap/react'
import { useEditorState } from '@tiptap/react'
import { Bold, Heading2, Italic, List, ListOrdered } from 'lucide-react'
import type { MouseEvent } from 'react'

type Chain = ReturnType<Editor['chain']>
type FormatState = {
  subheading: boolean
  bold: boolean
  italic: boolean
  bulletList: boolean
  orderedList: boolean
  canSubheading: boolean
  canBold: boolean
  canItalic: boolean
  canBulletList: boolean
  canOrderedList: boolean
}

const IDLE: FormatState = {
  subheading: false,
  bold: false,
  italic: false,
  bulletList: false,
  orderedList: false,
  canSubheading: false,
  canBold: false,
  canItalic: false,
  canBulletList: false,
  canOrderedList: false,
}

/** Focuses the editor synchronously, so typing continues straight after a toolbar click. */
function runCommand(editor: Editor | null, command: (chain: Chain) => Chain) {
  if (!editor) {
    return
  }

  editor.view.focus()
  command(editor.chain()).run()
}

/** A press on a control must not take focus from the editor, or the selection is lost. */
function keepEditorFocus(event: MouseEvent) {
  event.preventDefault()
}

const CONTROL_CLASS =
  'transition-[background-color,transform] duration-[120ms] ease-out active:scale-[0.97] motion-reduce:active:scale-100'

function FormatControls({
  editor,
  state,
  disabled,
}: {
  editor: Editor | null
  state: FormatState
  disabled: boolean
}) {
  const off = !editor || disabled

  return (
    <>
      <Toggle
        aria-label="Subheading"
        title="Subheading (Ctrl+Alt+2)"
        pressed={state.subheading}
        disabled={off || !state.canSubheading}
        onMouseDown={keepEditorFocus}
        onClick={() => runCommand(editor, (chain) => chain.toggleHeading({ level: 2 }))}
        className={`size-8 text-[#465A70] hover:bg-[#EFF4F8] hover:text-[#0F1E2E] data-[state=on]:bg-[#E2EBF3] data-[state=on]:text-[#0F1E2E] data-[state=on]:transition-none ${CONTROL_CLASS}`}
      >
        <Heading2 className="size-4" aria-hidden="true" />
      </Toggle>

      <Separator orientation="vertical" className="mx-1 h-4 bg-[#D6E0EA]" />

      <Toggle
        aria-label="Bold"
        title="Bold (⌘B / Ctrl+B)"
        pressed={state.bold}
        disabled={off || !state.canBold}
        onMouseDown={keepEditorFocus}
        onClick={() => runCommand(editor, (chain) => chain.toggleBold())}
        className={`size-8 text-[#465A70] hover:bg-[#EFF4F8] hover:text-[#0F1E2E] data-[state=on]:bg-[#E2EBF3] data-[state=on]:text-[#0F1E2E] data-[state=on]:transition-none ${CONTROL_CLASS}`}
      >
        <Bold className="size-4" aria-hidden="true" />
      </Toggle>
      <Toggle
        aria-label="Italic"
        title="Italic (⌘I / Ctrl+I)"
        pressed={state.italic}
        disabled={off || !state.canItalic}
        onMouseDown={keepEditorFocus}
        onClick={() => runCommand(editor, (chain) => chain.toggleItalic())}
        className={`size-8 text-[#465A70] hover:bg-[#EFF4F8] hover:text-[#0F1E2E] data-[state=on]:bg-[#E2EBF3] data-[state=on]:text-[#0F1E2E] data-[state=on]:transition-none ${CONTROL_CLASS}`}
      >
        <Italic className="size-4" aria-hidden="true" />
      </Toggle>

      <Separator orientation="vertical" className="mx-1 h-4 bg-[#D6E0EA]" />

      <Toggle
        aria-label="Bulleted list"
        title="Bulleted list (⌘⇧8 / Ctrl+Shift+8)"
        pressed={state.bulletList}
        disabled={off || !state.canBulletList}
        onMouseDown={keepEditorFocus}
        onClick={() => runCommand(editor, (chain) => chain.toggleBulletList())}
        className={`size-8 text-[#465A70] hover:bg-[#EFF4F8] hover:text-[#0F1E2E] data-[state=on]:bg-[#E2EBF3] data-[state=on]:text-[#0F1E2E] data-[state=on]:transition-none ${CONTROL_CLASS}`}
      >
        <List className="size-4" aria-hidden="true" />
      </Toggle>
      <Toggle
        aria-label="Numbered list"
        title="Numbered list (⌘⇧7 / Ctrl+Shift+7)"
        pressed={state.orderedList}
        disabled={off || !state.canOrderedList}
        onMouseDown={keepEditorFocus}
        onClick={() => runCommand(editor, (chain) => chain.toggleOrderedList())}
        className={`size-8 text-[#465A70] hover:bg-[#EFF4F8] hover:text-[#0F1E2E] data-[state=on]:bg-[#E2EBF3] data-[state=on]:text-[#0F1E2E] data-[state=on]:transition-none ${CONTROL_CLASS}`}
      >
        <ListOrdered className="size-4" aria-hidden="true" />
      </Toggle>
    </>
  )
}

/** Reads the editor's state only while there is an editor, so the hook never sees null. */
function LiveFormatControls({ editor, disabled }: { editor: Editor; disabled: boolean }) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      subheading: editor.isActive('heading', { level: 2 }),
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      bulletList: editor.isActive('bulletList'),
      orderedList: editor.isActive('orderedList'),
      canSubheading: editor.can().toggleHeading({ level: 2 }),
      canBold: editor.can().toggleBold(),
      canItalic: editor.can().toggleItalic(),
      canBulletList: editor.can().toggleBulletList(),
      canOrderedList: editor.can().toggleOrderedList(),
    }),
  }) as FormatState

  return <FormatControls editor={editor} state={state} disabled={disabled} />
}

/**
 * Formatting controls for the workspace top bar. Rendered in the same place before the editor exists,
 * disabled, so the bar does not shift when the editor mounts. Hidden below 640px of the main workspace container;
 * shortcuts still work there.
 */
export function DocumentFormatToolbar({
  editor,
  disabled,
}: {
  editor: Editor | null
  disabled: boolean
}) {
  return (
    <div
      role="toolbar"
      aria-label="Document formatting"
      className="hidden items-center gap-1 @min-[640px]/main:flex"
    >
      {editor ? (
        <LiveFormatControls editor={editor} disabled={disabled} />
      ) : (
        <FormatControls editor={null} state={IDLE} disabled={disabled} />
      )}
    </div>
  )
}
