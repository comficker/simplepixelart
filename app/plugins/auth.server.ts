export default defineNuxtPlugin(async () => {
    const authStore = useAuthStore()
    authStore.authOAUTH()
    await authStore.restore()
})
