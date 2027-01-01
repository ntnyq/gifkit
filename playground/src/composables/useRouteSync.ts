import { reactive, watch, onScopeDispose } from 'vue'
import { useRouter } from 'vue-router'
import { DEFAULT_CONTROLS } from '@/config/query'
import { buildQuery, parseQuery } from '@/router/url'
import type { Mode } from '@/types/studio'
import type { Studio } from './useStudio'

export function useRouteSync(studio: Studio) {
  const router = useRouter()
  const { job, background, view, split, zoom, sourceKey, filename } = studio
  const controls = reactive({ ...DEFAULT_CONTROLS })

  watch(
    () => controls.variant,
    value => {
      studio.variant.value = value
    },
    { flush: 'sync' },
  )

  watch(sourceKey, () => Object.assign(controls, DEFAULT_CONTROLS), {
    flush: 'sync',
  })

  function currentQuery() {
    return buildQuery(
      job.mode,
      {
        settings: job,
        controls,
        view: view.value,
        split: split.value,
        zoom: zoom.value,
        background: background.value,
      },
      !!filename.value,
    )
  }

  function applyRoute() {
    const route = router.currentRoute.value
    const mode = route.name as Mode
    const parsed = parseQuery(mode, route.query)

    studio.reset(mode, parsed.settings.scene)
    Object.assign(job, parsed.settings)
    Object.assign(controls, parsed.controls)
    view.value = parsed.view
    split.value = parsed.split
    zoom.value = parsed.zoom
    background.value = parsed.background
  }

  applyRoute()
  const removeHook = router.afterEach((to, _, failure) => {
    if (
      !failure &&
      (to.name !== job.mode ||
        to.fullPath !==
          router.resolve({ name: job.mode, query: currentQuery() }).fullPath)
    ) {
      applyRoute()
    }
  })

  onScopeDispose(removeHook)
  watch(
    () => ({
      name: job.mode,
      query: currentQuery(),
    }),
    target => {
      const route = router.currentRoute.value

      if (route.name !== job.mode) {
        router.push(target)
      } else if (route.fullPath !== router.resolve(target).fullPath) {
        router.replace(target)
      }
    },
    { immediate: true },
  )

  return controls
}
