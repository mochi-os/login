// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
// Not colocated under src/routes: the route generator turns any file there
// into a route.
import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { render, screen, waitFor } from '@testing-library/react'
import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  get: vi.fn(),
  session: vi.fn(),
  search: {} as Record<string, string>,
}))

vi.mock('@mochi/web', async (original) => ({
  ...(await original<typeof import('@mochi/web')>()),
  requestHelpers: { get: state.get, post: vi.fn() },
}))
vi.mock('@/services/auth-service', async (original) => ({
  ...(await original<typeof import('@/services/auth-service')>()),
  takeSession: state.session,
}))
// The pages read their search and navigate; the routes themselves are real.
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  useSearch: () => state.search,
  useNavigate: () => vi.fn(),
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}))

const { Route } = await import('@/routes/index')
const { methodsQuery } = await import('@/api/auth')
const { OauthButtons } =
  await import('@/features/auth/components/oauth-buttons')
const { LandingPage } = await import('@/features/landing/landing-page')
const { Mfa } = await import('@/features/auth/mfa')
const { useAuthStore } = await import('@/stores/auth-store')

// The id Lingui gives a message with no context: its source, hashed.
const messageId = (source: string) =>
  createHash('sha256').update(`${source}\u001f`).digest('base64').slice(0, 6)

const methods = {
  email: true,
  passkey: true,
  recovery: true,
  signup: true,
  oauth: { google: true },
}

type BeforeLoad = (options: {
  search: Record<string, string>
  context: { queryClient: QueryClient }
}) => Promise<unknown>

function client() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 0 } },
  })
}

describe('sign-in page', () => {
  beforeEach(() => {
    i18n.load('en', {})
    i18n.activate('en')
    state.get.mockReset().mockResolvedValue(methods)
    // Who the visitor is never answers here, so whatever is asked is asked
    // without waiting for it.
    state.session.mockReset().mockReturnValue(new Promise(() => {}))
  })

  it('asks for the sign-in methods and its own code before knowing who the visitor is', async () => {
    const preload = vi.fn(async () => {})
    const component = Route.options.component
    Route.options.component = Object.assign(() => null, { preload })
    try {
      void (Route.options.beforeLoad as unknown as BeforeLoad)({
        search: {},
        context: { queryClient: client() },
      })
      await waitFor(() => expect(state.get).toHaveBeenCalledTimes(1))
      expect(state.session).toHaveBeenCalled()
      expect(preload).toHaveBeenCalled()
    } finally {
      Route.options.component = component
    }
  })

  it('forgets the remembered network sign-ins when it is reached from a deliberate sign-out', async () => {
    const component = Route.options.component
    Route.options.component = Object.assign(() => null, {
      preload: async () => {},
    })
    try {
      localStorage.setItem('mochi:login:mastodon', 'mastodon.social')
      localStorage.setItem('mochi:language', 'de')
      state.session.mockResolvedValue(null)
      await (Route.options.beforeLoad as unknown as BeforeLoad)({
        search: {},
        context: { queryClient: client() },
      })
      // CONTROL: an ordinary visit keeps them.
      expect(localStorage.getItem('mochi:login:mastodon')).toBe(
        'mastodon.social'
      )
      await (Route.options.beforeLoad as unknown as BeforeLoad)({
        search: { signedout: '1' },
        context: { queryClient: client() },
      })
      expect(localStorage.getItem('mochi:login:mastodon')).toBeNull()
      expect(localStorage.getItem('mochi:language')).toBe('de')
    } finally {
      Route.options.component = component
      localStorage.clear()
    }
  })

  it('keeps what a visitor still signed in remembers, whoever linked them to a sign-out', async () => {
    const component = Route.options.component
    Route.options.component = Object.assign(() => null, {
      preload: async () => {},
    })
    try {
      localStorage.setItem('mochi:login:mastodon', 'mastodon.social')
      state.session.mockResolvedValue({ closing: false, hasIdentity: true })
      void (Route.options.beforeLoad as unknown as BeforeLoad)({
        search: { signedout: '1' },
        context: { queryClient: client() },
      })
      // The visitor leaves for their apps, the remembered server kept.
      await waitFor(() => expect(state.session).toHaveBeenCalled())
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(localStorage.getItem('mochi:login:mastodon')).toBe(
        'mastodon.social'
      )
    } finally {
      Route.options.component = component
      localStorage.clear()
    }
  })

  it("gives the sign-in dialog the page's answer rather than asking again", async () => {
    const queryClient = client()
    await queryClient.prefetchQuery(methodsQuery)
    render(
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <OauthButtons />
        </QueryClientProvider>
      </I18nProvider>
    )
    await screen.findByText(/Google/)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(state.get).toHaveBeenCalledTimes(1)
  })
})

describe('landing page', () => {
  it('takes the sign-out mark from the address once read, so a reload forgets nothing typed since', async () => {
    state.get.mockReset().mockResolvedValue(methods)
    i18n.load('en', {})
    i18n.activate('en')
    window.history.replaceState({}, '', '/?signedout=1&lang=de')
    state.search = { signedout: '1', lang: 'de' }
    try {
      render(
        <I18nProvider i18n={i18n}>
          <QueryClientProvider client={client()}>
            <LandingPage />
          </QueryClientProvider>
        </I18nProvider>
      )
      await waitFor(() => expect(window.location.search).toBe('?lang=de'))
    } finally {
      state.search = {}
      window.history.replaceState({}, '', '/')
    }
  })

  it("lists the apps in the order of the reader's own names for them", async () => {
    state.get.mockReset().mockResolvedValue(methods)
    // A language whose name for Wikis sorts before every other.
    i18n.load('xx', { [messageId('Wikis')]: 'Aardvark wikis' })
    i18n.activate('xx')
    try {
      render(
        <I18nProvider i18n={i18n}>
          <QueryClientProvider client={client()}>
            <LandingPage />
          </QueryClientProvider>
        </I18nProvider>
      )
      const wikis = await screen.findByText('Aardvark wikis')
      const chat = screen.getByText('Chat')
      expect(
        wikis.compareDocumentPosition(chat) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
    } finally {
      i18n.load('en', {})
      i18n.activate('en')
    }
  })
})

describe('second factor page', () => {
  beforeEach(() => {
    i18n.load('en', {})
    i18n.activate('en')
    state.get.mockReset().mockResolvedValue(methods)
    // The authenticator's code field measures itself; jsdom has no observer.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    )
  })

  const show = (remaining: string[]) => {
    useAuthStore.setState({
      mfa: { required: true, partial: 'p', remaining },
    })
    render(
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={client()}>
          <Mfa />
        </QueryClientProvider>
      </I18nProvider>
    )
  }

  it('says what to do with one factor in a whole sentence of its own', () => {
    show(['totp'])
    expect(
      screen.getByText('Enter the code from your authenticator app')
    ).toBeTruthy()
  })

  it('names no factor in the sentence for several, each block being labelled', () => {
    show(['email', 'oauth'])
    expect(screen.getByText('Complete each step below')).toBeTruthy()
    expect(screen.getByText('Email code')).toBeTruthy()
    expect(screen.getByText('Linked account')).toBeTruthy()
    // Never a sentence built from the factors' names.
    expect(screen.queryByText(/^Enter your/)).toBeNull()
  })
})
