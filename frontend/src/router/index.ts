import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    layout?: 'minimal'
  }
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior() {
    return { top: 0 }
  },
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
    },
    {
      path: '/objetivos',
      name: 'objectives',
      component: () => import('../views/ObjectivesView.vue'),
    },
    {
      path: '/ferramentas',
      name: 'tools',
      component: () => import('../views/ToolsView.vue'),
    },
    {
      path: '/radar-do-futuro',
      name: 'retention-radar',
      component: () => import('../views/RetentionRadarView.vue'),
    },
    {
      path: '/planos',
      name: 'plans',
      component: () => import('../views/PlansView.vue'),
    },
    {
      path: '/quem-somos',
      name: 'about',
      component: () => import('../views/AboutView.vue'),
    },
    {
      path: '/apoie',
      name: 'support',
      component: () => import('../views/SupportView.vue'),
    },
    {
      path: '/patrocine',
      name: 'sponsor',
      component: () => import('../views/SponsorView.vue'),
    },
    {
      path: '/comecar',
      name: 'onboarding',
      component: () => import('../views/OnboardingView.vue'),
      meta: { layout: 'minimal' },
    },
    {
      path: '/estudar',
      name: 'study-session',
      component: () => import('../views/StudySessionView.vue'),
    },
    {
      path: '/u/:username',
      name: 'social-profile',
      component: () => import('../views/SocialProfileView.vue'),
    },
    {
      path: '/grupos',
      name: 'social-groups',
      component: () => import('../views/SocialGroupsView.vue'),
    },
    {
      path: '/grupos/:slug',
      name: 'social-group',
      component: () => import('../views/SocialGroupView.vue'),
    },
  ],
})

export default router
