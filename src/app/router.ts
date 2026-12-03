import { createRouter, createWebHashHistory } from 'vue-router'
import WorkspacePage from '@/pages/WorkspacePage.vue'
import ConvertPage from '@/pages/ConvertPage.vue'

export const router = createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'workspace', component: WorkspacePage, props: routeProps },
    { path: '/convert', name: 'convert', component: ConvertPage, props: routeProps },
  ],
})

function routeProps(route: { query: Record<string, unknown> }) {
  const q = route.query
  const theme = typeof q.theme === 'string' ? q.theme : undefined
  const embedded = q.embedded === '1' || q.embedded === 'true'
  const intent = q.intent === 'compress' ? 'compress' : 'convert'
  return { theme, embedded, intent }
}
