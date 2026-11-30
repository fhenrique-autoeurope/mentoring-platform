import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { beforeEach, describe, expect, it } from 'vitest'
import HomeView from './HomeView.vue'
import NotFoundView from './NotFoundView.vue'
import PlaceholderView from './PlaceholderView.vue'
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

describe('PlaceholderView', () => {
  it('shows the route title and the Trello card that builds the screen', async () => {
    const routes = [
      {
        path: '/search',
        name: 'search',
        component: PlaceholderView,
        meta: { title: 'Find mentors', card: '11' },
      },
    ]
    const { wrapper } = await mountWith(PlaceholderView, { routes, path: '/search' })
    expect(wrapper.find('h1').text()).toBe('Find mentors')
    expect(wrapper.text()).toContain('This screen is not built yet (Trello card 11).')
    expect(wrapper.find('a').attributes('href')).toBe('/')
  })
})

describe('HomeView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('offers sign-up and log-in to guests', async () => {
    const { wrapper } = await mountWith(HomeView)
    expect(wrapper.find('h1').text()).toContain('Find a mentor')
    const links = wrapper.findAll('a').map((a) => a.text())
    expect(links).toEqual(['Create an account', 'Log in'])
    expect(wrapper.text()).not.toContain('Welcome back')
  })

  it('greets a signed-in user with name, role and profile links', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const auth = useAuthStore()
    auth.user = { id: 1, name: 'Ana', email: 'ana@example.com', role: 'mentor', timezone: 'Europe/Lisbon' }

    const { wrapper } = await mountWith(HomeView, { pinia })
    expect(wrapper.find('h2').text()).toBe('Welcome back, Ana')
    expect(wrapper.text()).toContain('You are signed in as a mentor.')
    const links = wrapper.findAll('a').map((a) => a.text())
    expect(links).toEqual(['See my next steps', 'Go to my profile'])
    expect(wrapper.text()).not.toContain('Create an account')
  })
})
