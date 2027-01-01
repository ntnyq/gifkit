import { createRouter, createWebHistory } from 'vue-router'
import App from '@/App.vue'
import { createRoutes } from './routes'

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: createRoutes(App),
})
