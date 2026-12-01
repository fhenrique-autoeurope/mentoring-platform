import { createApp } from 'vue'
import { createPinia } from 'pinia'
import './style.css'
import App from './App.vue'
import { createAppRouter } from './router'
import { handleSessionEnded } from './router/sessionEnded'

const app = createApp(App)
const pinia = createPinia()
app.use(pinia)
const router = createAppRouter()
app.use(router)

// Any 401 means the session ended: back to login (see router/sessionEnded.js).
handleSessionEnded(pinia, router)

// Global error handler for uncaught errors
app.config.errorHandler = (err, instance, info) => {
  console.error('[Vue Error]', err, info)
}

// Catch unhandled promise rejections
window.addEventListener('unhandledrejection', (event) => {
  console.error('[Unhandled Rejection]', event.reason)
})

app.mount('#app')
