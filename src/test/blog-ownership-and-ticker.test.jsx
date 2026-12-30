import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import HeroNewsCard from '../components/landing/HeroNewsCard.jsx'
import { AuthContext } from '../context/AuthContext.jsx'
import { BlogManagerDashboardPage } from '../pages/blogManager/BlogManagerDashboardPage.jsx'
import { BlogMediaLibraryPage } from '../pages/blogManager/BlogMediaLibraryPage.jsx'
import { BlogPostsListPage } from '../pages/blogManager/BlogPostsListPage.jsx'

function renderWithBlogAuth(ui, { user, route = '/blog-manager/dashboard', queryClient } = {}) {
  const client =
    queryClient ||
    new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    })

  const value = {
    user,
    status: user ? 'authenticated' : 'anonymous',
    isAuthenticated: Boolean(user),
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn(),
    refresh: vi.fn(),
  }

  return {
    queryClient: client,
    ...render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[route]}>
          <AuthContext.Provider value={value}>{ui}</AuthContext.Provider>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  }
}

describe('BLOG-003B & BLOG-003C Blog Ownership Isolation, Admin Oversight & Hero News Ticker', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.CSS = { supports: () => true }
  })

  it('isolates BlogManagerDashboardPage React Query cache per user ID and displays personal labels', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const u = String(url)
      if (u.includes('/blog-manager/dashboard')) {
        const callCount = globalThis.fetch.mock.calls.length
        const isFirstUser = callCount === 1
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: {
                stats: {
                  drafts: isFirstUser ? 2 : 0,
                  published: isFirstUser ? 1 : 0,
                  trending: 0,
                  landingNews: 0,
                },
                recentlyUpdated: isFirstUser
                  ? [{ id: 10, title: 'Manager A Secret Draft', status: 'draft', contentType: 'blog', updatedAt: new Date().toISOString() }]
                  : [],
                recentActivity: [],
                landingPreview: { trending: [], latest: [] },
              },
            }),
            { status: 200 },
          ),
        )
      }
      return Promise.resolve(new Response(JSON.stringify({ success: true, data: [] }), { status: 200 }))
    })

    const sharedClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const managerA = { id: 101, role: 'blog_manager', fullName: 'Manager A', email: 'a@example.com' }
    const managerB = { id: 102, role: 'blog_manager', fullName: 'Manager B', email: 'b@example.com' }

    const first = renderWithBlogAuth(<BlogManagerDashboardPage />, { user: managerA, queryClient: sharedClient })
    expect(await screen.findByText('My Drafts')).toBeInTheDocument()
    expect(await screen.findByText('Manager A Secret Draft')).toBeInTheDocument()
    first.unmount()

    renderWithBlogAuth(<BlogManagerDashboardPage />, { user: managerB, queryClient: sharedClient })
    expect(await screen.findByText('My Drafts')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByText('Manager A Secret Draft')).not.toBeInTheDocument()
    })
  })

  it('hides mutation controls for non-owned published posts and non-owned media in Blog Manager portal', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const u = String(url)
      if (u.includes('/blog-manager/posts')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: {
                items: [
                  {
                    id: 11,
                    slug: 'own-post',
                    title: 'My Own Draft',
                    contentType: 'blog',
                    status: 'draft',
                    version: 1,
                    isOwner: true,
                    isReadOnly: false,
                    updatedAt: new Date().toISOString(),
                  },
                  {
                    id: 12,
                    slug: 'other-published',
                    title: 'Other Published Article',
                    contentType: 'news',
                    status: 'published',
                    version: 1,
                    isOwner: false,
                    isReadOnly: true,
                    updatedAt: new Date().toISOString(),
                  },
                ],
                total: 2,
                page: 1,
                pageSize: 15,
              },
            }),
            { status: 200 },
          ),
        )
      }
      if (u.includes('/blog-manager/media')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: {
                items: [
                  { id: 1, originalFilename: 'mine.webp', mimeType: 'image/webp', byteSize: 2048, altText: 'Mine', uploadedBy: 101 },
                  { id: 2, originalFilename: 'theirs.webp', mimeType: 'image/webp', byteSize: 2048, altText: 'Theirs', uploadedBy: 102 },
                ],
                total: 2,
              },
            }),
            { status: 200 },
          ),
        )
      }
      return Promise.resolve(new Response(JSON.stringify({ success: true, data: [] }), { status: 200 }))
    })

    const managerA = { id: 101, role: 'blog_manager', fullName: 'Manager A', email: 'a@example.com' }

    const postsView = renderWithBlogAuth(<BlogPostsListPage scope="blog-manager" />, { user: managerA, route: '/blog-manager/posts' })
    expect(await screen.findByText('My Own Draft')).toBeInTheDocument()
    expect(screen.getByText('Other Published Article')).toBeInTheDocument()
    expect(screen.getByText('Read-only')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /edit/i })).toHaveLength(1)
    postsView.unmount()

    renderWithBlogAuth(<BlogMediaLibraryPage />, { user: managerA, route: '/blog-manager/media' })
    expect(await screen.findByText('mine.webp')).toBeInTheDocument()
    expect(screen.getByText('theirs.webp')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /edit info/i })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: /delete/i })).toHaveLength(1)
  })

  it('shows Public author, Created by, and creator filter on Admin BlogPostsListPage', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const u = String(url)
      if (u.includes('/admin/staff')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: { items: [{ id: 101, fullName: 'Priya Sharma' }] },
            }),
            { status: 200 },
          ),
        )
      }
      if (u.includes('/admin/blog/posts')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: {
                items: [
                  {
                    id: 21,
                    slug: 'grid-policy',
                    title: 'Grid Policy 2026',
                    contentType: 'news',
                    status: 'draft',
                    version: 1,
                    authorDisplayName: 'Editorial Desk',
                    createdByName: 'Priya Sharma',
                    updatedAt: new Date().toISOString(),
                  },
                ],
                total: 1,
                page: 1,
                pageSize: 15,
              },
            }),
            { status: 200 },
          ),
        )
      }
      return Promise.resolve(new Response(JSON.stringify({ success: true, data: [] }), { status: 200 }))
    })

    const admin = { id: 1, role: 'admin', fullName: 'Super Admin', email: 'admin@example.com' }
    renderWithBlogAuth(<BlogPostsListPage scope="admin" />, { user: admin, route: '/admin/blog/posts' })

    expect(await screen.findByText('Grid Policy 2026')).toBeInTheDocument()
    expect(screen.getByText(/Public author: Editorial Desk/i)).toBeInTheDocument()
    expect(screen.getByText(/Created by: Priya Sharma/i)).toBeInTheDocument()
    expect(await screen.findByLabelText(/Filter by creator/i)).toBeInTheDocument()
  })

  it('handles 0 and 1 articles statically in HeroNewsCard without ticker animation', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, data: { trending: [], latest: [] } }), { status: 200 }),
    )

    const emptyView = renderWithBlogAuth(<HeroNewsCard />, { user: null, route: '/' })
    expect(await screen.findByText(/No published news updates yet/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /pause news scroll/i })).not.toBeInTheDocument()
    emptyView.unmount()

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            trending: [],
            latest: [{ id: 1, slug: 'solo-story', contentType: 'news', headline: 'Solo Solar Story', publishedAt: new Date().toISOString() }],
          },
        }),
        { status: 200 },
      ),
    )

    const { container } = renderWithBlogAuth(<HeroNewsCard />, { user: null, route: '/' })
    expect(await screen.findByText('Solo Solar Story')).toBeInTheDocument()
    expect(container.querySelector('.hero-news__track--animated')).toBeNull()
    expect(container.querySelector('.hero-news__list--duplicate')).toBeNull()
    expect(screen.queryByRole('button', { name: /pause news scroll/i })).not.toBeInTheDocument()
  })

  it('animates 2+ articles continuously on mobile and desktop with accessible single-copy focus and pause controls', async () => {
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            trending: [{ id: 1, slug: 'story-one', contentType: 'news', headline: 'First Energy Story', publishedAt: new Date().toISOString() }],
            latest: [{ id: 2, slug: 'story-two', contentType: 'news', headline: 'Second Energy Story', publishedAt: new Date().toISOString() }],
          },
        }),
        { status: 200 },
      ),
    )

    const { container } = renderWithBlogAuth(<HeroNewsCard />, { user: null, route: '/' })
    expect(await screen.findByText('First Energy Story')).toBeInTheDocument()

    await waitFor(() => {
      const track = container.querySelector('.hero-news__track--animated')
      expect(track).not.toBeNull()
      expect(track.style.getPropertyValue('--hero-news-duration')).not.toBe('')
    })

    const duplicate = container.querySelector('.hero-news__list--duplicate')
    expect(duplicate).not.toBeNull()
    expect(duplicate).toHaveAttribute('aria-hidden', 'true')
    duplicate.querySelectorAll('a').forEach((link) => {
      expect(link).toHaveAttribute('tabindex', '-1')
    })

    const primaryLinks = container.querySelectorAll('.hero-news__half:not(.hero-news__list--duplicate) a.hero-news__link')
    expect(primaryLinks.length).toBe(2)
    primaryLinks.forEach((link) => {
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
      expect(link).not.toHaveAttribute('tabindex', '-1')
    })

    const pauseBtn = screen.getByRole('button', { name: /pause news scroll/i })
    await act(async () => {
      fireEvent.click(pauseBtn)
    })
    expect(container.querySelector('.hero-news__track--paused')).not.toBeNull()
    expect(screen.getByRole('button', { name: /resume news scroll/i })).toBeInTheDocument()
  })
})
