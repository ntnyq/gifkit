import { createApp } from 'vue'
import { RouterView } from 'vue-router'
import { i18n } from '@/i18n'
import { router } from '@/router'

const app = createApp(RouterView)

app.use(i18n)
app.use(router)

router.isReady().then(() => app.mount('#app'))
