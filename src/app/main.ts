import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from '@/app/App.vue'
import { router } from '@/app/router'
// Patch FabricImage.applyFilters before any editor canvas is created.
import '@/utils/fabricFilterBackend'
import 'tdesign-vue-next/es/style/index.css'
import '@/styles/spa-shell.css'
import '@/styles/tokens.css'
import '@/styles/theme.css'
import '@/styles/editor-ui.css'

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.mount('#app')
