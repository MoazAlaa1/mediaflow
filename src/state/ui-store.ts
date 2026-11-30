import { create } from 'zustand'

export type NavigationTab = 'dashboard' | 'downloads' | 'queue' | 'completed' | 'settings' | 'about'

export interface ToastMessage {
  id: string
  title: string
  description?: string
  type: 'info' | 'success' | 'warning' | 'error'
  durationMs?: number
}

interface UIState {
  sidebarCollapsed: boolean
  mobileNavOpen: boolean
  activeTab: NavigationTab
  globalSearch: string
  toasts: ToastMessage[]
  logModalOpen: boolean
  shortcutsModalOpen: boolean

  toggleSidebar: () => void
  setSidebarCollapsed: (collapsed: boolean) => void
  setMobileNavOpen: (open: boolean) => void
  setActiveTab: (tab: NavigationTab) => void
  setGlobalSearch: (query: string) => void
  addToast: (toast: Omit<ToastMessage, 'id'>) => void
  removeToast: (id: string) => void
  setLogModalOpen: (open: boolean) => void
  setShortcutsModalOpen: (open: boolean) => void
}

export const useUIStore = create<UIState>((set) => ({
  sidebarCollapsed: false,
  mobileNavOpen: false,
  activeTab: 'dashboard',
  globalSearch: '',
  toasts: [],
  logModalOpen: false,
  shortcutsModalOpen: false,

  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
  setMobileNavOpen: (open) => set({ mobileNavOpen: open }),
  setActiveTab: (tab) => set({ activeTab: tab, mobileNavOpen: false }),
  setGlobalSearch: (query) => set({ globalSearch: query }),

  addToast: (toast) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const duration = toast.durationMs ?? 4000

    set((state) => {
      // 1. Prevent duplicate toast spam with identical title and description
      const isDuplicate = state.toasts.some(
        (t) => t.title === toast.title && t.description === toast.description,
      )
      if (isDuplicate) {
        return state
      }

      // 2. Cap maximum concurrent visible toasts to 4 to prevent UI flooding
      const MAX_TOASTS = 4
      const existingToasts =
        state.toasts.length >= MAX_TOASTS
          ? state.toasts.slice(state.toasts.length - MAX_TOASTS + 1)
          : state.toasts

      return {
        toasts: [...existingToasts, { ...toast, id }],
      }
    })

    if (duration > 0) {
      setTimeout(() => {
        set((state) => ({
          toasts: state.toasts.filter((t) => t.id !== id),
        }))
      }, duration)
    }
  },

  removeToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),

  setLogModalOpen: (open) => set({ logModalOpen: open }),
  setShortcutsModalOpen: (open) => set({ shortcutsModalOpen: open }),
}))
