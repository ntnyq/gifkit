import type { Component } from 'vue'
import type { RouteRecordRaw } from 'vue-router'
import { DEFAULT_MODE, EXAMPLE_LIST } from '@/examples'
import { getSlug } from './url'

export function createRoutes(component: Component): RouteRecordRaw[] {
  return [
    ...EXAMPLE_LIST.map(({ name }) => ({
      name,
      path: '/' + getSlug(name),
      component,
    })),
    { path: '/:pathMatch(.*)*', redirect: { name: DEFAULT_MODE } },
  ]
}
