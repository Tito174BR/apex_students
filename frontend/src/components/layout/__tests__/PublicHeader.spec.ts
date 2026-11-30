import { beforeEach, describe, expect, it } from 'vitest'
import { mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PublicHeader from '../PublicHeader.vue'
import { useAuthStore } from '@/stores/auth'

function mountHeader() {
  return mount(PublicHeader, {
    global: {
      stubs: { RouterLink: RouterLinkStub, InstallAppButton: true, AppBrand: true },
    },
  })
}

function linkTargets(wrapper: ReturnType<typeof mountHeader>): unknown[] {
  return wrapper.findAllComponents(RouterLinkStub).map((link) => link.props('to'))
}

describe('PublicHeader', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('mostra o atalho para o painel de estudo quando o aluno está logado', () => {
    useAuthStore().user = { name: 'Marcus', email: 'aluno@example.com' }

    expect(linkTargets(mountHeader())).toContain('/estudar')
  })

  it('não mostra o painel para visitante', () => {
    expect(linkTargets(mountHeader())).not.toContain('/estudar')
  })
})
