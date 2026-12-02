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
