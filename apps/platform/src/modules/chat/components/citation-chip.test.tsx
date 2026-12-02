import '../../../lib/test-dom'
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { LibraryChatSource } from '@plano/shared'
import { CitationChip, CitationPopoverGroup } from './citation-chip'

const rdtr: LibraryChatSource = {
  kind: 'library',
  documentId: 'doc-rdtr',
  documentTitle: 'Perda Kota Surabaya Nomor 8 Tahun 2018 tentang RDTR dan Peraturan Zonasi',
  pageStart: 42,
  pageEnd: 42,
  heading: 'BAB IV › Pasal 12',
  quote: '(3) KDB paling tinggi 60 persen dari luas persil.',
  ref: 2,
  sentence: 3,
}

const wholePassage: LibraryChatSource = {
  ...rdtr,
  documentId: 'doc-perwali',
  documentTitle: 'Perwali Kota Surabaya Nomor 89 Tahun 2024 tentang Pedoman Teknis',
  pageStart: 7,
  pageEnd: 8,
  heading: 'Pasal 3',
  quote: 'Whole Passage text.',
  ref: 1,
  sentence: undefined,
}

function renderChip(sources: LibraryChatSource[]) {
  return render(
    <CitationPopoverGroup>
      <p>
        Claim <CitationChip sources={sources} />
      </p>
    </CitationPopoverGroup>,
  )
}

describe('CitationChip', () => {
  afterEach(cleanup)

  it('opens a popover with the full title, heading, pages and quote on click', () => {
    renderChip([rdtr])

    fireEvent.click(screen.getByRole('button', { name: /RDTR · Ps\. 12\(3\) · p\. 42/ }))

    const dialog = screen.getByRole('dialog')
    assert.match(dialog.textContent ?? '', /Perda Kota Surabaya Nomor 8 Tahun 2018/)
    assert.match(dialog.textContent ?? '', /BAB IV › Pasal 12/)
    assert.match(dialog.textContent ?? '', /p\. 42/)
    assert.match(dialog.textContent ?? '', /KDB paling tinggi 60 persen dari luas persil\./)
    assert.equal(screen.queryByRole('link'), null)
  })

  it('closes on Escape and returns focus to the chip', async () => {
    renderChip([rdtr])
    const chip = screen.getByRole('button', { name: /RDTR/ })

    fireEvent.click(chip)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

    assert.equal(screen.queryByRole('dialog') === null, true)
    await waitFor(() => assert.equal(document.activeElement === chip, true))
  })

  it('closes on an outside pointer down', async () => {
    renderChip([rdtr])

    fireEvent.click(screen.getByRole('button', { name: /RDTR/ }))
    assert.ok(screen.getByRole('dialog'))
    await new Promise((resolve) => setTimeout(resolve, 0))

    fireEvent.pointerDown(document.body)
    fireEvent.mouseDown(document.body)
    fireEvent.mouseUp(document.body)
    fireEvent.click(document.body)

    await waitFor(() => assert.equal(screen.queryByRole('dialog') === null, true))
  })

  it('opens without motion for a keyboard press, and with motion for a pointer press', () => {
    renderChip([rdtr])
    const chip = screen.getByRole('button', { name: /RDTR/ })

    fireEvent.click(chip, { detail: 0 })
    assert.ok(screen.getByRole('dialog').hasAttribute('data-instant'))

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    fireEvent.click(chip, { detail: 1 })
    assert.equal(screen.getByRole('dialog').hasAttribute('data-instant'), false)
  })

  it('opens on hover after a short delay, then switches to the next chip at once', async () => {
    renderChip([wholePassage, rdtr])
    const [first, second] = screen.getAllByRole('button', { name: /❝/ })

    fireEvent.pointerOver(first, { pointerType: 'mouse' })
    assert.equal(screen.queryByRole('dialog') === null, true)
    await waitFor(() => assert.ok(screen.getByRole('dialog')))
    assert.match(screen.getByRole('dialog').textContent ?? '', /Whole Passage text\./)

    fireEvent.pointerOver(second, { pointerType: 'mouse' })
    assert.match(screen.getByRole('dialog').textContent ?? '', /KDB paling tinggi/)
    assert.ok(screen.getByRole('dialog').hasAttribute('data-instant'))
  })

  it('shows numbered chips for several sources and each quote on its own', () => {
    renderChip([wholePassage, rdtr])

    const group = screen.getByRole('group', { name: 'Citations' })
    assert.match(group.textContent ?? '', /❝ 1.*❝ 2/)

    fireEvent.click(screen.getByRole('button', { name: /❝ 1/ }))
    assert.match(screen.getByRole('dialog').textContent ?? '', /Whole Passage text\./)
    assert.equal(screen.getByRole('dialog').textContent?.includes('KDB'), false)
  })
})
