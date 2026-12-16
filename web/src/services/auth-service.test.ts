// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { QueryClient } from '@tanstack/react-query'
import { createMemoryHistory, createRouter } from '@tanstack/react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  authenticate: vi.fn(),
  loaded: false,
  release: null as (() => void) | null,
}))

vi.mock('@mochi/web', async (original) => ({
  ...(await original<typeof import('@mochi/web')>()),
  requestHelpers: { get: state.get, post: state.post },
}))

// The WebAuthn library arrives only when a test lets it.
vi.mock('@simplewebauthn/browser', async () => {
  await new Promise<void>((resolve) => (state.release = resolve))
  state.loaded = true
  return { startAuthentication: state.authenticate }
})

const { routeTree } = await import('@/routeTree.gen')
const { Route } = await import('@/routes/index')
const { useAuthStore } = await import('@/stores/auth-store')
const { hold, startOauth } = await import('@/lib/oauth-providers')
const { appUrl, safeRedirect } = await import('@/lib/redirect')
const {
  completeMfa,
  discardSession,
  passkeyLogin,
  prefetchSignIn,
  recoveryLogin,
  totpLogin,
  verifyCode,
} = await import('@/services/auth-service')

type BeforeLoad = (options: {
  search: Record<string, string>
  context: { queryClient: QueryClient }
}) => Promise<unknown>

const beforeLoad = (search: Record<string, string>, queryClient: QueryClient) =>
  (Route.options.beforeLoad as unknown as BeforeLoad)({
    search,
    context: { queryClient },
  })

const methods = { email: true, passkey: true, recovery: true, signup: true }
const signedIn = {
  user: { email: 'ann@example.com', name: 'Ann', status: 'active' },
  identity: { name: 'Ann', privacy: 'public' },
}

function opened(address: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: [address] }),
  })
  return { router, queryClient }
}

const asked = (path: string) =>
  state.get.mock.calls.filter(([url]) => url === path).length

const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

// The answer to /_/identity, held until the test gives it.
let answer: {
  resolve: (value: unknown) => void
  reject: (error: unknown) => void
}

beforeEach(() => {
  discardSession()
  useAuthStore.getState().clearAuth()
  state.post.mockReset()
  state.get.mockReset().mockImplementation((path: string) => {
    if (path === '/_/auth/methods') return Promise.resolve(methods)
    if (path === '/_/identity') {
      return new Promise((resolve, reject) => (answer = { resolve, reject }))
    }
    return Promise.reject(new Error(`unexpected ${path}`))
  })
})

// THE POINT: the router renders inside I18nProvider, which shows a spinner
// until the language catalogue has loaded, so the sign-in page asked who the
// visitor is, and for its methods, only once the catalogue was in. They are
// asked as the script loads, and the route takes the answers already under way.
describe('the sign-in page asks before its catalogue loads', () => {
  it("asks who the visitor is, for the methods and for the page's code, once", async () => {
    const { router, queryClient } = opened('/')
    const load = vi.spyOn(router, 'loadRouteChunk')
    prefetchSignIn(router, queryClient)
    expect(load).toHaveBeenCalledWith(router.routesById['/'])
    expect(asked('/_/identity')).toBe(1)
    expect(asked('/_/auth/methods')).toBe(1)
    const loading = beforeLoad({}, queryClient)
    answer.reject(new Error('401'))
    await expect(loading).resolves.toBeUndefined()
    expect(asked('/_/identity')).toBe(1)
    expect(asked('/_/auth/methods')).toBe(1)
  })

  it('takes the early answer once, and asks afresh at every check after', async () => {
    const { router, queryClient } = opened('/')
    prefetchSignIn(router, queryClient)
    const first = beforeLoad({}, queryClient)
    answer.reject(new Error('401'))
    await first
    const second = beforeLoad({}, queryClient)
    expect(asked('/_/identity')).toBe(2)
    answer.reject(new Error('401'))
    await expect(second).resolves.toBeUndefined()
  })

  // Another tab may have signed the visitor out, or in as someone else, since.
  it('asks afresh when the early answer is no longer fresh', async () => {
    const replace = vi.fn()
    vi.stubGlobal('location', { ...window.location, replace })
    const now = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
    try {
      const { router, queryClient } = opened('/')
      prefetchSignIn(router, queryClient)
      answer.resolve(signedIn)
      await settle()
      clock.mockReturnValue(now + 6_000)
      const loading = beforeLoad({}, queryClient)
      expect(asked('/_/identity')).toBe(2)
      answer.reject(new Error('401'))
      await expect(loading).resolves.toBeUndefined()
      expect(useAuthStore.getState().user).toBeNull()
      expect(replace).not.toHaveBeenCalled()
    } finally {
      clock.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('asks nothing on another page', () => {
    const { router, queryClient } = opened('/codes')
    prefetchSignIn(router, queryClient)
    expect(state.get).not.toHaveBeenCalled()
  })
})

// A visitor sent back to sign in again has their state cleared; a session
// answer applied before the clear would sign them straight back in.
describe('the early session check and reauth', () => {
  it('is not asked for an address asking for reauth', async () => {
    const { router, queryClient } = opened('/?reauth=1')
    prefetchSignIn(router, queryClient)
    expect(asked('/_/identity')).toBe(0)
    expect(asked('/_/auth/methods')).toBe(1)
    await beforeLoad({ reauth: '1' }, queryClient)
    await settle()
    expect(asked('/_/identity')).toBe(0)
    expect(useAuthStore.getState().user).toBeNull()
  })

  it('reaches the store only when the route takes it, never past a reauth', async () => {
    const replace = vi.fn()
    vi.stubGlobal('location', { ...window.location, replace })
    try {
      const { router, queryClient } = opened('/')
      prefetchSignIn(router, queryClient)
      // The server says the visitor is signed in, before any route asks.
      answer.resolve(signedIn)
      await settle()
      expect(useAuthStore.getState().user).toBeNull()

      await beforeLoad({ reauth: '1' }, queryClient)
      await settle()
      expect(useAuthStore.getState().user).toBeNull()

      // The next check asks again rather than taking the dropped answer.
      const loading = beforeLoad({}, queryClient)
      expect(asked('/_/identity')).toBe(2)
      answer.reject(new Error('401'))
      await expect(loading).resolves.toBeUndefined()
      expect(useAuthStore.getState().user).toBeNull()
      expect(replace).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

// THE POINT: a passkey sign-in loaded the WebAuthn library and only then asked
// the server for the challenge; neither needs the other.
describe('passkey sign-in', () => {
  it('asks for the challenge without waiting for the library', async () => {
    state.authenticate.mockResolvedValue({ id: 'credential' })
    state.post.mockImplementation((path: string) => {
      if (path === '/_/auth/passkey/begin') {
        return Promise.resolve({ ceremony: 'c1', options: {} })
      }
      if (path === '/_/auth/passkey/finish') {
        return Promise.resolve({ name: 'Ann' })
      }
      return Promise.reject(new Error(`unexpected ${path}`))
    })
    const signing = passkeyLogin()
    await vi.waitFor(() =>
      expect(state.post).toHaveBeenCalledWith('/_/auth/passkey/begin', {})
    )
    expect(state.loaded).toBe(false)
    await vi.waitFor(() => expect(state.release).not.toBeNull())
    state.release!()
    await expect(signing).resolves.toEqual({})
    expect(state.authenticate).toHaveBeenCalledWith({ optionsJSON: {} })
    expect(state.post).toHaveBeenCalledWith('/_/auth/passkey/finish', {
      ceremony: 'c1',
      id: 'credential',
    })
  })
})

// A login that carried a pending Mastodon or Bluesky sign-in answers whether
// it added the account; the page holds which network it was.
describe('a network account the login did not add', () => {
  const held = () => sessionStorage.getItem('mochi:network')

  // Each completion answers as given, the first factor too.
  const answer = (body: Record<string, unknown>) =>
    state.post.mockImplementation((path: string) =>
      path === '/_/auth/verify'
        ? Promise.resolve(body)
        : Promise.reject(new Error(`unexpected ${path}`))
    )

  beforeEach(() => {
    sessionStorage.clear()
    useAuthStore.setState({ missed: null, next: null })
  })

  it('is recorded when the login answers joined false, and the held network spent', async () => {
    hold('mastodon')
    answer({ name: 'Ann', joined: false })
    await verifyCode('123456')
    expect(useAuthStore.getState().missed).toBe('mastodon')
    expect(held()).toBeNull()
  })

  it('is not recorded when the login added it, and the held network spent', async () => {
    hold('bluesky')
    answer({ name: 'Ann', joined: true })
    await verifyCode('123456')
    expect(useAuthStore.getState().missed).toBeNull()
    expect(held()).toBeNull()
  })

  it('is not recorded when the login carried no sign-in, and the held network spent', async () => {
    hold('bluesky')
    answer({ name: 'Ann' })
    await verifyCode('123456')
    expect(useAuthStore.getState().missed).toBeNull()
    expect(held()).toBeNull()
  })

  it('is not recorded when no network was held', async () => {
    answer({ name: 'Ann', joined: false })
    await verifyCode('123456')
    expect(useAuthStore.getState().missed).toBeNull()
  })

  // The browser's cookie names the last sign-in any of its tabs began, so
  // another tab's may have replaced this one's: the server names the network
  // it acted on.
  it("names the tab's held network where the server joined another's in its place", async () => {
    hold('mastodon')
    answer({ name: 'Ann', joined: true, network: 'bluesky' })
    await verifyCode('123456')
    expect(useAuthStore.getState().missed).toBe('mastodon')
  })

  it('is not recorded when the server joined the held network', async () => {
    hold('bluesky')
    answer({ name: 'Ann', joined: true, network: 'bluesky' })
    await verifyCode('123456')
    expect(useAuthStore.getState().missed).toBeNull()
  })

  it('names the network the server names where the tab held none', async () => {
    answer({ name: 'Ann', joined: false, network: 'bluesky' })
    await verifyCode('123456')
    expect(useAuthStore.getState().missed).toBe('bluesky')
  })

  it("names the tab's held network over the one the server names", async () => {
    hold('mastodon')
    answer({ name: 'Ann', joined: false, network: 'bluesky' })
    await verifyCode('123456')
    expect(useAuthStore.getState().missed).toBe('mastodon')
  })

  it('stays held through a second factor, which completes the login', async () => {
    hold('mastodon')
    state.post.mockImplementation((path: string) => {
      if (path === '/_/auth/verify') {
        return Promise.resolve({
          mfa: true,
          partial: 'p',
          remaining: ['totp'],
        })
      }
      if (path === '/_/auth/methods') {
        return Promise.resolve({ name: 'Ann', joined: false })
      }
      return Promise.reject(new Error(`unexpected ${path}`))
    })
    await verifyCode('123456')
    expect(held()).toBe('mastodon')
    await completeMfa('totp', '654321')
    expect(useAuthStore.getState().missed).toBe('mastodon')
    expect(held()).toBeNull()
  })

  // The second factor is a page of its own (/codes), reached by a full load.
  it('stays held across a reload', async () => {
    hold('mastodon')
    vi.resetModules()
    const reloaded = await import('@/services/auth-service')
    const store = (await import('@/stores/auth-store')).useAuthStore
    answer({ name: 'Ann', joined: false })
    await reloaded.verifyCode('123456')
    expect(store.getState().missed).toBe('mastodon')
    expect(held()).toBeNull()
  })
})

// A login made by redirect (an OAuth provider, or an OAuth second factor) has
// no answer to read: the server sends it by the sign-in page, with ?missed=,
// when the network account it carried was not added.
describe('a login made by redirect that did not add its network account', () => {
  const held = () => sessionStorage.getItem('mochi:network')
  const queryClient = () =>
    new QueryClient({ defaultOptions: { queries: { retry: false } } })

  beforeEach(() => {
    sessionStorage.clear()
    useAuthStore.setState({ missed: null, next: null })
  })

  it('is told on the sign-in page, and goes on only once told', async () => {
    const replace = vi.fn()
    vi.stubGlobal('location', { ...window.location, replace })
    try {
      const loading = beforeLoad(
        { missed: 'bluesky', redirect: '/feeds/' },
        queryClient()
      )
      answer.resolve(signedIn)
      await loading
      expect(useAuthStore.getState().missed).toBe('bluesky')
      expect(replace).not.toHaveBeenCalled()
      useAuthStore.getState().proceed()
      expect(replace).toHaveBeenCalledWith(safeRedirect('/feeds/'))
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("names the tab's held network, and spends it", async () => {
    hold('mastodon')
    const replace = vi.fn()
    vi.stubGlobal('location', { ...window.location, replace })
    try {
      const loading = beforeLoad({ missed: 'bluesky' }, queryClient())
      answer.resolve(signedIn)
      await loading
      expect(useAuthStore.getState().missed).toBe('mastodon')
      expect(held()).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("names the tab's held network where another was joined in its place", async () => {
    hold('mastodon')
    const replace = vi.fn()
    vi.stubGlobal('location', { ...window.location, replace })
    try {
      const loading = beforeLoad(
        { joined: 'bluesky', redirect: '/feeds/' },
        queryClient()
      )
      answer.resolve(signedIn)
      await loading
      expect(useAuthStore.getState().missed).toBe('mastodon')
      expect(held()).toBeNull()
      expect(replace).not.toHaveBeenCalled()
      useAuthStore.getState().proceed()
      expect(replace).toHaveBeenCalledWith(safeRedirect('/feeds/'))
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('goes straight on where the network joined is the one the tab held, and spends it', async () => {
    hold('bluesky')
    const replace = vi.fn()
    vi.stubGlobal('location', { ...window.location, replace })
    try {
      void beforeLoad({ joined: 'bluesky', redirect: '/feeds/' }, queryClient())
      answer.resolve(signedIn)
      await settle()
      expect(useAuthStore.getState().missed).toBeNull()
      expect(replace).toHaveBeenCalledWith(safeRedirect('/feeds/'))
      expect(held()).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('is told before a closing account goes on to be reactivated', async () => {
    const replace = vi.fn()
    vi.stubGlobal('location', { ...window.location, replace })
    try {
      const loading = beforeLoad(
        { missed: 'bluesky', redirect: '/feeds/' },
        queryClient()
      )
      answer.resolve({
        ...signedIn,
        user: { ...signedIn.user, status: 'closing' },
      })
      await loading
      expect(useAuthStore.getState().missed).toBe('bluesky')
      expect(replace).not.toHaveBeenCalled()
      useAuthStore.getState().proceed()
      expect(replace).toHaveBeenCalledWith(appUrl('closing'))
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('spends a network the tab still held when a signed-in visitor arrives with nothing missed', async () => {
    hold('mastodon')
    const replace = vi.fn()
    vi.stubGlobal('location', { ...window.location, replace })
    try {
      void beforeLoad({}, queryClient())
      answer.resolve(signedIn)
      await settle()
      expect(replace).toHaveBeenCalled()
      expect(useAuthStore.getState().missed).toBeNull()
      expect(held()).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

// THE POINT: the server joined the browser's pending Mastodon or Bluesky
// account to whichever login the browser made next, so a sign-in someone
// began and left let the next person to sign in there take it. It now joins
// one only to a login whose request asks, and the page asks only while the
// tab holds that sign-in.
describe('a login asks to add the network account the tab holds', () => {
  const body = (path: string) => {
    const calls = state.post.mock.calls.filter(([url]) => url === path)
    return calls[calls.length - 1]?.[1] as Record<string, unknown> | undefined
  }

  // Each way a login completes, driven with the server answering at once.
  const ways: Record<string, [string, () => Promise<unknown>]> = {
    'the emailed code': ['/_/auth/verify', () => verifyCode('123456')],
    'the authenticator code': [
      '/_/auth/totp',
      () => totpLogin('ann@example.com', '654321'),
    ],
    'a second factor': [
      '/_/auth/methods',
      () => {
        useAuthStore.getState().setMfa('p', ['totp'])
        return completeMfa('totp', '654321')
      },
    ],
    'a recovery code': ['/_/auth/recovery', () => recoveryLogin('ann', 'code')],
    'a passkey': [
      '/_/auth/passkey/finish',
      async () => {
        const signing = passkeyLogin()
        await vi.waitFor(() => expect(state.release).not.toBeNull())
        state.release!()
        return signing
      },
    ],
    'a provider': [
      '/_/auth/oauth/google/begin',
      () => startOauth('google', { redirect: '/feeds/' }),
    ],
  }

  beforeEach(() => {
    sessionStorage.clear()
    useAuthStore.setState({ missed: null, next: null })
    state.authenticate.mockResolvedValue({ id: 'credential' })
    state.post.mockImplementation((path: string) => {
      if (path === '/_/auth/passkey/begin') {
        return Promise.resolve({ ceremony: 'c1', options: {} })
      }
      if (path === '/_/auth/oauth/google/begin') {
        return Promise.resolve({ url: 'https://accounts.example/authorize' })
      }
      return Promise.resolve({ name: 'Ann' })
    })
    // The provider's address, which jsdom cannot go to.
    vi.stubGlobal('location', { ...window.location, href: '' })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  for (const [way, [path, sign]] of Object.entries(ways)) {
    it(`asks by ${way} while the tab holds a network sign-in`, async () => {
      hold('bluesky')
      await sign()
      expect(body(path)).toMatchObject({ join: true })
    })

    it(`does not ask by ${way} when the tab holds none`, async () => {
      await sign()
      expect(body(path)).toBeDefined()
      expect(body(path)).not.toHaveProperty('join')
    })
  }
})
