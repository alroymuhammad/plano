import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { numberSentences, splitSentences } from './sentences'

describe('splitSentences', () => {
  it('splits after sentence-ending punctuation followed by a capital letter', () => {
    assert.deepEqual(splitSentences('Pasal 2 mengatur izin. Pasal 3 mengatur sanksi.'), [
      'Pasal 2 mengatur izin.',
      'Pasal 3 mengatur sanksi.',
    ])
  })

  it('keeps "No." inside a regulation name intact', () => {
    assert.deepEqual(
      splitSentences('Peraturan Daerah No. 8 Tahun 2018 tentang RDTR. Berlaku sejak ditetapkan.'),
      ['Peraturan Daerah No. 8 Tahun 2018 tentang RDTR.', 'Berlaku sejak ditetapkan.'],
    )
  })

  it('keeps "ayat (3)" and other clause references intact', () => {
    assert.deepEqual(
      splitSentences('Sesuai Pasal 12 ayat (3) huruf a, izin diberikan. Lanjutan ketentuan.'),
      ['Sesuai Pasal 12 ayat (3) huruf a, izin diberikan.', 'Lanjutan ketentuan.'],
    )
  })

  it('splits after a closing quote or bracket that follows the terminator', () => {
    assert.deepEqual(splitSentences('Pasal 1 berbunyi "KDB maksimal 60%." Pasal 2 mengatur KLB.'), [
      'Pasal 1 berbunyi "KDB maksimal 60%."',
      'Pasal 2 mengatur KLB.',
    ])
    assert.deepEqual(splitSentences('Ketentuan berlaku (lihat ayat (3)). Pasal 2 mengatur KLB.'), [
      'Ketentuan berlaku (lihat ayat (3)).',
      'Pasal 2 mengatur KLB.',
    ])
  })

  it('keeps Indonesian administrative abbreviations with dots intact', () => {
    assert.deepEqual(
      splitSentences(
        'Berlaku Pasal 1 s.d. Pasal 5 di Kec. Gubeng, Kel. Airlangga, Prov. Jawa Timur.',
      ),
      ['Berlaku Pasal 1 s.d. Pasal 5 di Kec. Gubeng, Kel. Airlangga, Prov. Jawa Timur.'],
    )
    assert.deepEqual(splitSentences('Dibuat oleh Budi Santoso, S.H. Pasal 2 mengatur KLB.'), [
      'Dibuat oleh Budi Santoso, S.H. Pasal 2 mengatur KLB.',
    ])
  })

  it('keeps a name ending in S.H. attached to a lowercase continuation', () => {
    assert.deepEqual(splitSentences('Disusun oleh Budi Santoso, S.H. dan tim perencana.'), [
      'Disusun oleh Budi Santoso, S.H. dan tim perencana.',
    ])
  })

  it('splits each line on its own, so headings and list items stay separate', () => {
    assert.deepEqual(splitSentences('Pasal 2\nIsi pasal dua'), ['Pasal 2', 'Isi pasal dua'])
    assert.deepEqual(splitSentences('1. Ketentuan umum\n2. Lainnya'), [
      '1. Ketentuan umum',
      '2. Lainnya',
    ])
  })

  it('does not split inside numbers, abbreviations, or before a lowercase word', () => {
    assert.deepEqual(splitSentences('Rp 1.000.000 per m2 dan a. Huruf b.'), [
      'Rp 1.000.000 per m2 dan a. Huruf b.',
    ])
    assert.deepEqual(splitSentences('Izin diatur dll. yang berlaku di Kota Uji.'), [
      'Izin diatur dll. yang berlaku di Kota Uji.',
    ])
  })

  it('returns the text verbatim, with no empty sentences', () => {
    const text = 'KDB 60%.\n\nPasal 4 mengatur tinggi! Apakah berlaku? Ya.'
    const sentences = splitSentences(text)

    assert.deepEqual(sentences, ['KDB 60%.', 'Pasal 4 mengatur tinggi!', 'Apakah berlaku?', 'Ya.'])
    for (const sentence of sentences) {
      assert.ok(text.includes(sentence), `${sentence} is not verbatim text`)
    }
  })
})

describe('numberSentences', () => {
  it('numbers sentences from 1 in order', () => {
    assert.deepEqual(numberSentences('Satu. Dua.'), [
      { index: 1, text: 'Satu.' },
      { index: 2, text: 'Dua.' },
    ])
  })
})
