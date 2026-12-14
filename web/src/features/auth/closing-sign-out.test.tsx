// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
// Not colocated under src/routes: the route generator turns any file there
// into a route.
import type { ReactNode } from 'react'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
}))

vi.mock('@mochi/web', async (original) => ({
  ...(await original<typeof import('@mochi/web')>()),
  requestHelpers: { get: state.get, post: state.post },
}))
vi.mock('@/features/auth/auth-layout', () => ({
  AuthLayout: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))

const { Route } = await import('@/routes/closing')

describe('closing account page', () => {
  beforeEach(() => {
    i18n.load('en', {})
    i18n.activate('en')
    state.get.mockReset().mockResolvedValue({ user: { status: 'closing' } })
    state.post.mockReset().mockResolvedValue({})
    localStorage.clear()
  })

  it('forgets the remembered network sign-ins as the user signs out', async () => {
    localStorage.setItem('mochi:login:bluesky', 'alice.bsky.social')
    localStorage.setItem('mochi:language', 'de')
    const Component = Route.options.component as () => ReactNode
    render(
      <I18nProvider i18n={i18n}>
        <Component />
      </I18nProvider>
    )
    const button = await screen.findByRole('button', {
      name: 'Continue closing and sign out',
    })
    // CONTROL: shown, the page has forgotten nothing yet.
    expect(localStorage.getItem('mochi:login:bluesky')).toBe(
      'alice.bsky.social'
    )
    fireEvent.click(button)
    await waitFor(() =>
      expect(state.post).toHaveBeenCalledWith('/_/logout', {})
    )
    await waitFor(() =>
      expect(localStorage.getItem('mochi:login:bluesky')).toBeNull()
    )
    expect(localStorage.getItem('mochi:language')).toBe('de')
  })
})
