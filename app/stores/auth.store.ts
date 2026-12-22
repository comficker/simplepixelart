import {defineStore} from 'pinia'
import useStatefulCookie from "~/composables/useStatefulCookie";
import {useNativeFetch} from "~/composables/useCustomFetch";
import {clearWorkspaceFull} from "~/helper/workspaceSnapshot";
import type {User} from "~/types";

export const useAuthStore = defineStore('auth', () => {
    const route = useRoute()
    const authToken = useStatefulCookie('auth_token')
    const authTokenRefresh = useStatefulCookie('auth_token_refresh')
    const logged = ref<User | null>(null)

    const isLogged = computed(() => !!logged.value)

    const resetCookie = () => {
        authToken.value = ""
        authTokenRefresh.value = ""
    }

    const resetStorage = () => {
        localStorage.setItem('workspace_current', "")
        localStorage.setItem('histories', "{}")
        localStorage.setItem('workspaces', "{}")
        localStorage.removeItem('workspace_layout')
        localStorage.removeItem('sp_local_tilesets')
        void clearWorkspaceFull()
    }

    const authOAUTH = () => {
        if (route.query.access_token) {
            authToken.value = route.query.access_token + ''
            if (route.query.refresh_token) {
                authTokenRefresh.value = route.query.refresh_token + ''
            }
        }
    }

    const refreshToken = async (retry = 0) => {
        if (authTokenRefresh.value && retry == 0) {
            const res = await useNativeFetch<{ refresh?: string, access: string }>("/auth/token/refresh", {
                method: 'POST',
                body: {
                    "refresh": authTokenRefresh.value
                }
            }).catch(() => null)
            if (res) {
                authToken.value = res.access
                return
            }
        } else {
            authToken.value = ''
            authTokenRefresh.value = ''
        }
    }

    /** Username + password, against /auth/login or /auth/register.
     *
     *  Both endpoints answer the same way: the token pair on success, and a
     *  `{messages: [CODE]}` list of uppercase codes on failure -- so one
     *  caller handles either. The request still carries the current Bearer
     *  token when there is one: that is how the backend recognises a
     *  device-auth guest and folds its work into the account being signed
     *  into, the same as the OAuth path.
     */
    const loginLocal = async (
        username: string,
        password: string,
        mode: 'login' | 'register' = 'login',
        email?: string,
    ) => {
        // On the way in `username` may be either a username or an email --
        // the backend resolves it. On the way up it is always the username,
        // with the email a separate optional field.
        const res = await useNativeFetch<{ refresh: string, access: string }>(
            mode === 'register' ? '/auth/register' : '/auth/login',
            {method: 'POST', body: email ? {username, password, email} : {username, password}}
        )
        authToken.value = res.access
        authTokenRefresh.value = res.refresh
        track(mode === 'register' ? 'sign_up' : 'login', {method: 'password'})
        await fetchInfo()
    }

    const logout = async () => {
        resetCookie()
        resetStorage()
        await useRouter().push('/')
        await fetchInfo()
    }

    async function fetchInfo() {
        if (authToken.value) {
            const res = await useNativeFetch<User>('/auth/user').catch(() => {
                authToken.value = ''
                return null
            })
            // An email used as a username is never shown: the API names that
            // account `user-<id>` everywhere, so the app does too. `login`
            // keeps the real one for the settings form.
            if (res) {
                res.login = res.username
                if (res.username?.includes('@')) res.username = `user-${res.id}`
            }
            logged.value = res
            return res
        }
        logged.value = null
        return null
    }

    return {
        isLogged,
        fetchInfo,
        logged,
        authOAUTH,
        loginLocal,
        logout,
        refreshToken
    }
})
