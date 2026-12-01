import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { beforeEach, describe, expect, it } from 'vitest'
import HomeView from './HomeView.vue'
import NotFoundView from './NotFoundView.vue'
import { useAuthStore } from '../stores/auth'

function makeRouter(routes) {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { template: '<div />' } },
      { path: '/register', name: 'register', component: { template: '<div />' } },
      { path: '/login', name: 'login', component: { template: '<div />' } },
      { path: '/welcome', name: 'welcome', component: { template: '<div />' } },
      { path: '/profile', name: 'profile-edit', component: { template: '<div />' } },
      { path: '/mentors', name: 'mentors', component: { template: '<div />' } },
      ...routes,
    ],
  })
}

async function mountWith(component, { routes = [], path = '/', pinia = createPinia() } = {}) {
  setActivePinia(pinia)
  const router = makeRouter(routes)
  router.push(path)
  await router.isReady()
  const wrapper = mount(component, { global: { plugins: [pinia, router] } })
  await flushPromises()
  return { wrapper, router, pinia }
}

describe('NotFoundView', () => {
  it('shows the not-found heading and a link back to home', async () => {
    const { wrapper } = await mountWith(NotFoundView, { path: '/missing' })
    expect(wrapper.find('h1').text()).toBe('Page not found')
    const link = wrapper.find('a.btn')
    expect(link.text()).toBe('Go to home')
    expect(link.attributes('href')).toBe('/')
  })
})

describe('HomeView (landing page)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  const hrefs = (wrapper) => wrapper.findAll('a').map((a) => a.attributes('href'))

  it('explains the value for both roles, how it works, and that prices are not payments', async () => {
    const { wrapper } = await mountWith(HomeView)
    const text = wrapper.text()
    expect(wrapper.find('h1').text()).toContain('Find a mentor')
    expect(text).toContain('I want a mentor')
    expect(text).toContain('I want to mentor')
    expect(text).toContain('How it works')
    expect(text).toContain('Review, then book')
    expect(text).toContain('No payment is taken in the app.')
    expect(text).toContain('shown for information')
  })

  it('has one h1 and headings that do not skip levels', async () => {
    const { wrapper } = await mountWith(HomeView)
    expect(wrapper.findAll('h1')).toHaveLength(1)
    const levels = wrapper.findAll('h1, h2, h3').map((h) => Number(h.element.tagName[1]))
    for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1]).toBeLessThanOrEqual(1)
    // every section is named by its heading
    for (const section of wrapper.findAll('section[aria-labelledby]')) {
      expect(wrapper.find(`#${section.attributes('aria-labelledby')}`).exists()).toBe(true)
    }
  })

  it('offers sign-up for each role, log in and browsing to guests', async () => {
    const { wrapper } = await mountWith(HomeView)
    const text = wrapper.text()
    expect(text).toContain('Sign up as a mentee')
    expect(text).toContain('Sign up as a mentor')
    expect(text).toContain('Browse mentors first')
    const links = hrefs(wrapper)
    expect(links).toContain('/register')
    expect(links).toContain('/login')
    expect(links).toContain('/mentors')
    expect(wrapper.text()).not.toContain('Welcome back')
  })

  it('does not promise reviews, notifications, payments or video links', async () => {
    const { wrapper } = await mountWith(HomeView)
    const text = wrapper.text()
    expect(text).toContain('does not include reviews, notifications, payments or video calls')
    // No promising wording outside that disclaimer.
    // ("Review, then book" is the step where you check your own booking before confirming.)
    const withoutDisclaimer = text
      .replace(/does not include reviews, notifications, payments or video calls/, '')
      .replace('Review, then book', '')
    expect(withoutDisclaimer).not.toMatch(/\b(rating|reviews?|notif\w+|video|pay online|secure payment|invoice)\b/i)
    // Payment is only ever mentioned as "no payment is taken".
    for (const match of withoutDisclaimer.matchAll(/payments?/gi)) {
      expect(withoutDisclaimer.slice(match.index - 3, match.index + 20).toLowerCase()).toContain('no payment is taken')
    }
  })

  it('greets a signed-in user with name, role and next-step links, without sign-up prompts', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const auth = useAuthStore()
    auth.user = { id: 1, name: 'Ana', email: 'ana@example.com', role: 'mentor', timezone: 'Europe/Lisbon' }

    const { wrapper } = await mountWith(HomeView, { pinia })
    expect(wrapper.find('h2').text()).toBe('Welcome back, Ana')
    expect(wrapper.text()).toContain('You are signed in as a mentor.')
    expect(wrapper.text()).not.toContain('Create an account')
    expect(wrapper.text()).not.toContain('Sign up as')
    expect(wrapper.text()).not.toContain('Ready to start?')
    const links = hrefs(wrapper)
    expect(links).toContain('/welcome')
    expect(links).toContain('/profile')
    expect(links).not.toContain('/register')
  })

  it('shows mentees a Find mentors shortcut when signed in', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    useAuthStore().user = { id: 2, name: 'Bea', email: 'b@example.com', role: 'mentee', timezone: 'Asia/Tokyo' }
    const { wrapper } = await mountWith(HomeView, { pinia })
    expect(hrefs(wrapper)).toContain('/mentors')
  })
})
