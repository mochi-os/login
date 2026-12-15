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
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  session: vi.fn(),
  navigate: vi.fn(),
  search: {} as Record<string, string>,
}))

vi.mock('@mochi/web', async (original) => ({
  ...(await original<typeof import('@mochi/web')>()),
  requestHelpers: { get: state.get, post: state.post },
}))
vi.mock('@/services/auth-service', async (original) => ({
  ...(await original<typeof import('@/services/auth-service')>()),
  takeSession: state.session,
}))
// The pages read their search and navigate; the routes themselves are real.
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  useSearch: () => state.search,
  useNavigate: () => state.navigate,
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
  Outlet: () => null,
}))
vi.mock('@simplewebauthn/browser', () => ({
  startAuthentication: async () => ({ id: 'credential' }),
}))

const { Route } = await import('@/routes/index')
const { Route: Root } = await import('@/routes/__root')
const { methodsQuery } = await import('@/api/auth')
const { OauthButtons } =
  await import('@/features/auth/components/oauth-buttons')
const { LandingPage } = await import('@/features/landing/landing-page')
const { Mfa } = await import('@/features/auth/mfa')
const { Recovery } = await import('@/features/auth/recovery')
const { UserAuthForm } =
  await import('@/features/auth/sign-in/components/user-auth-form')
const { hold } = await import('@/lib/oauth-providers')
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

  // A signed-in visitor sent here to be told a network account was not
  // added goes on once told; the sign-in dialog a redirect opens for anyone
  // else would stand behind the notice, with nothing to sign in to.
  it('opens no sign-in dialog for a visitor told a network account was not added', async () => {
    state.get.mockReset().mockResolvedValue(methods)
    i18n.load('en', {})
    i18n.activate('en')
    const page = (search: Record<string, string>) => {
      state.search = search
      return render(
        <I18nProvider i18n={i18n}>
          <QueryClientProvider client={client()}>
            <LandingPage />
          </QueryClientProvider>
        </I18nProvider>
      )
    }
    try {
      // CONTROL: a redirect alone opens it.
      const plain = page({ redirect: '/feeds/' })
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeNull())
      plain.unmount()
      const missed = page({ redirect: '/feeds/', missed: 'bluesky' })
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(screen.queryByRole('dialog')).toBeNull()
      missed.unmount()
      // Nor for one told the network joined was not the one the tab held.
      page({ redirect: '/feeds/', joined: 'bluesky' })
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(screen.queryByRole('dialog')).toBeNull()
    } finally {
      state.search = {}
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

// THE POINT: a login that carried a Mastodon or Bluesky sign-in, and did not
// add its account (another user holds it, or a racing login spent it), signed
// the user in and said nothing. It still signs them in, then says so.
describe('a network account the login did not add', () => {
  const went = vi.fn()
  const notice =
    'Your Mastodon account was not added. Sign in with it again to add it.'
  const Shell = Root.options.component as () => ReactNode

  // The page, in the root every page renders in.
  const show = (page: ReactNode) =>
    render(
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={client()}>
          {page}
          <Shell />
        </QueryClientProvider>
      </I18nProvider>
    )

  // Where a full-page navigation goes, which jsdom cannot follow.
  const follow = () => {
    const href = window.location.href
    vi.stubGlobal('location', {
      ...window.location,
      replace: went,
      get href() {
        return href
      },
      set href(url: string) {
        went(url)
      },
    })
  }

  // The server's answers, the completed login's as given.
  const answer = (completion: Record<string, unknown>) =>
    state.post.mockImplementation((path: string) => {
      switch (path) {
        case '/_/auth/begin':
          return Promise.resolve({ methods: ['email'], allowed: ['email'] })
        case '/_/auth/code':
          return Promise.resolve({ status: 'ok' })
        case '/_/auth/passkey/begin':
          return Promise.resolve({ ceremony: 'c1', options: {} })
        case '/_/auth/verify':
        case '/_/auth/passkey/finish':
        case '/_/auth/recovery':
          return Promise.resolve({ name: 'Ann', ...completion })
      }
      return Promise.reject(new Error(`unexpected ${path}`))
    })

  // Every way a login completes on the web, each driven to its end.
  const sites: Record<string, () => Promise<void>> = {
    'the sign-in page, by passkey': async () => {
      show(<LandingPage />)
      fireEvent.click(screen.getByRole('button', { name: 'Sign up or log in' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Passkey' }))
    },
    'the sign-in form, by emailed code': async () => {
      show(<UserAuthForm />)
      fireEvent.change(screen.getByPlaceholderText('Email'), {
        target: { value: 'ann@example.com' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Next' }))
      await screen.findByText('Paste the login code you received by email')
      fireEvent.change(screen.getByRole('textbox'), {
        target: { value: '123456' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
    },
    'the recovery page': async () => {
      show(<Recovery />)
      fireEvent.change(screen.getByPlaceholderText('Recovery code'), {
        target: { value: 'code' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
    },
    'the second factor page, by passkey': async () => {
      useAuthStore.setState({
        mfa: { required: true, partial: 'p', remaining: ['passkey'] },
      })
      show(<Mfa />)
      fireEvent.click(
        screen.getByRole('button', { name: 'Verify with passkey' })
      )
    },
  }

  beforeEach(() => {
    i18n.load('en', {})
    i18n.activate('en')
    state.get.mockReset().mockResolvedValue(methods)
    state.post.mockReset()
    state.navigate.mockReset()
    state.search = {}
    went.mockReset()
    sessionStorage.clear()
    useAuthStore.getState().clearAuth()
    useAuthStore.setState({ missed: null, next: null })
    // The root's toaster follows the system theme; jsdom has no media queries.
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: false,
      media,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('is held from the sign-in page the network sent the user back to', async () => {
    window.history.replaceState({}, '', '/?network=bluesky')
    try {
      show(<LandingPage />)
      await waitFor(() =>
        expect(sessionStorage.getItem('mochi:network')).toBe('bluesky')
      )
    } finally {
      window.history.replaceState({}, '', '/')
    }
  })

  it('is not held from an address a signed-in visitor is told on', async () => {
    window.history.replaceState({}, '', '/?missed=mastodon&network=bluesky')
    state.search = { missed: 'mastodon' }
    try {
      show(<LandingPage />)
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(sessionStorage.getItem('mochi:network')).toBeNull()
      expect(screen.queryByRole('dialog')).toBeNull()
    } finally {
      window.history.replaceState({}, '', '/')
      state.search = {}
    }
  })

  for (const [where, drive] of Object.entries(sites)) {
    it(`is said on ${where}, which goes on only once it is read`, async () => {
      follow()
      hold('mastodon')
      answer({ joined: false })
      await drive()
      await screen.findByText(notice)
      expect(went).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
      await waitFor(() => expect(went).toHaveBeenCalledWith('/'))
      expect(went).toHaveBeenCalledTimes(1)
      await waitFor(() => expect(screen.queryByText(notice)).toBeNull())
    })
  }

  const atOnce: Array<[string, Record<string, unknown>, boolean]> = [
    ['the login added the account', { joined: true }, true],
    ['the login carried no sign-in', {}, true],
    ['no network was held', { joined: false }, false],
  ]
  for (const [why, completion, holding] of atOnce) {
    it(`is not said when ${why}, and the page goes on at once`, async () => {
      follow()
      if (holding) hold('mastodon')
      answer(completion)
      await sites['the recovery page']()
      await waitFor(() => expect(went).toHaveBeenCalledWith('/'))
      expect(screen.queryByRole('alertdialog')).toBeNull()
    })
  }
})
