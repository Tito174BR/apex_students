import { defineStore } from 'pinia'

export const useUiStore = defineStore('ui', {
  state: () => ({
    mobileMenuOpen: false,
    isScrolled: false,
  }),
  actions: {
    toggleMobileMenu(): void {
      this.mobileMenuOpen = !this.mobileMenuOpen
    },
    closeMobileMenu(): void {
      this.mobileMenuOpen = false
    },
    setScrolled(scrolled: boolean): void {
      this.isScrolled = scrolled
    },
  },
})
