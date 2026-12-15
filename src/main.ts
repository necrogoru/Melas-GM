import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { initLocale } from '@/composables/game/useLocale'
import '@/styles/sal-tokens.css'
import App from '@/App.vue'

initLocale()

const app = createApp(App)

app.use(createPinia())

app.mount('#app')
