// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { describe, expect, it, vi } from 'vitest'

// The restore upload's own client, so the form it sends can be read.
const state = vi.hoisted(() => ({
  post: vi.fn(async () => ({ data: { status: 'ok', uid: 'u' } })),
}))

vi.mock('@mochi/web', async (original) => ({
  ...(await original<typeof import('@mochi/web')>()),
  createHttpClient: () => ({ post: state.post }),
}))

const { signupRestore, trimmed } = await import('@/services/auth-service')

describe('restore passphrase', () => {
  it('sends the phrase with what a paste picked up at its ends removed', async () => {
    const bundle = new File(['x'], 'b.zip')
    await signupRestore(
      'ann@example.com',
      ' \u00a0correct horse battery\n',
      bundle,
      '123456'
    )
    const form = (state.post.mock.calls[0] as unknown[])[1] as FormData
    expect(form.get('passphrase')).toBe('correct horse battery')
  })

  it('trims exactly the characters both exports trim, of every one there is', () => {
    // Android's trim (Kotlin's Char.isWhitespace: Java's isWhitespace or
    // isSpaceChar); the web's is JavaScript's own trim.
    const android = new Set([
      0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x1c, 0x1d, 0x1e, 0x1f, 0x20, 0xa0, 0x1680,
      0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008,
      0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000,
    ])
    const wrong: string[] = []
    for (let point = 0; point <= 0xffff; point++) {
      if (point >= 0xd800 && point <= 0xdfff) continue
      const c = String.fromCharCode(point)
      const both = c.trim() === '' && android.has(point)
      if ((trimmed(c + 'x' + c) === 'x') !== both) wrong.push(point.toString(16))
    }
    expect(wrong).toEqual([])
  })

  it('takes from the ends only what both exports trim, and leaves the middle as given', () => {
    // ASCII whitespace, the space separators, and the line and paragraph separators
    expect(
      trimmed('\t\n\v\f\r \u2003\u3000\u2028phrase words\u2029\u202f\u00a0 ')
    ).toBe('phrase words')
    // Between the words, a tab or a no-break space is the phrase's own.
    expect(trimmed('phrase\twords\u00a0here')).toBe('phrase\twords\u00a0here')
    // Only the web's trim takes U+FEFF, only Android's U+001C-U+001F: a phrase
    // the other sealed may end with one.
    expect(trimmed('\ufeffphrase words\ufeff')).toBe('\ufeffphrase words\ufeff')
    expect(trimmed('\u001cphrase words\u001f')).toBe('\u001cphrase words\u001f')
    // U+0085 is neither's.
    expect(trimmed('phrase words\u0085')).toBe('phrase words\u0085')
  })
})
