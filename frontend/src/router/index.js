import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { createAuthGuard } from './guards'
import { installNavigationErrors } from './navigationError'
import HomeView from '../views/HomeView.vue'

export const APP_NAME = 'Mentoring'

export const routes = [
  { path: '/', name: 'home', component: HomeView, meta: { title: 'Home' } },
  {
    path: '/login',
    name: 'login',
    component: () => import('../views/LoginView.vue'),
    meta: { title: 'Log in', guestOnly: true },
  },
  {
    path: '/register',
    name: 'register',
    component: () => import('../views/RegisterView.vue'),
    meta: { title: 'Sign up', guestOnly: true },
  },
  {
    path: '/welcome',
    name: 'welcome',
    component: () => import('../views/WelcomeView.vue'),
    meta: { title: 'Welcome', requiresAuth: true },
  },
  {
    path: '/agenda',
    name: 'agenda',
    component: () => import('../views/AgendaView.vue'),
    meta: { title: 'My agenda', requiresAuth: true, roles: ['mentor'] },
  },
  {
    path: '/mentors',
    name: 'mentors',
    component: () => import('../views/MentorSearchView.vue'),
    meta: { title: 'Find mentors' },
  },
  {
    path: '/users/:id(\\d+)/book',
    name: 'book',
    component: () => import('../views/BookingReviewView.vue'),
    meta: { title: 'Review your booking', requiresAuth: true, roles: ['mentee'] },
  },
  {
    path: '/sessions',
    name: 'sessions',
    component: () => import('../views/SessionsView.vue'),
    meta: { title: 'My sessions', requiresAuth: true },
  },
  {
    path: '/profile',
    name: 'profile-edit',
    component: () => import('../views/ProfileEditView.vue'),
    meta: { title: 'My profile', requiresAuth: true },
  },
  {
    path: '/users/:id(\\d+)',
    name: 'profile-public',
    component: () => import('../views/PublicProfileView.vue'),
    meta: { title: 'Profile' },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('../views/NotFoundView.vue'),
    meta: { title: 'Page not found' },
  },
]

export function createAppRouter(history = createWebHistory()) {
  const router = createRouter({
    history,
    routes,
    scrollBehavior(to, from, saved) {
      return saved ?? { top: 0 }
    },
  })
  router.beforeEach(createAuthGuard(() => useAuthStore()))
  installNavigationErrors(router)
  router.afterEach((to) => {
    if (typeof document !== 'undefined') {
      document.title = to.meta.title ? `${to.meta.title} · ${APP_NAME}` : APP_NAME
    }
  })
  return router
}
