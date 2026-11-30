import { defineStore } from 'pinia'
import { ApiError, isModerationError } from '@/lib/api'
import { socialApi, type ApiGroup, type GroupBundle } from '@/lib/socialApi'
import { ME_ID, useSocialStore } from '@/stores/social'
import { useMessagesStore } from '@/stores/messages'
import type { Community, GroupPrivacy, StudyGroup } from '@/types/social'

// Comunidades e grupos de estudo. Dados do backend (/api/v1/social — regras
// em core/social); este store é o cache da tela.

export const GROUP_NAME_MIN = 3
export const GROUP_NAME_MAX = 60
export const GROUP_DESCRIPTION_MAX = 300

export type GroupRole = 'admin' | 'member' | 'requested' | 'none'

export interface NewGroupInput {
  name: string
  description: string
  privacy: GroupPrivacy
  topic: string
  communityId?: string | null
}

interface GroupsState {
  groups: StudyGroup[]
  communities: Community[]
  loaded: boolean
  /** Última carga falhou: 'communities', 'groups' ou 'group:<id>' (a tela avisa). */
  failed: Record<string, boolean>
}

function toGroup(raw: ApiGroup): StudyGroup {
  return { ...raw, inviteCode: raw.inviteCode }
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError && error.message ? error.message : fallback
}

export const useGroupsStore = defineStore('groups', {
  state: (): GroupsState => ({ groups: [], communities: [], loaded: false, failed: {} }),

  getters: {
    // --- Comunidades -----------------------------------------------------------
    communityById: (state) => (id: string) => state.communities.find((c) => c.id === id) ?? null,
    communityBySlug: (state) => (slug: string) =>
      state.communities.find((c) => c.slug === slug) ?? null,
    isCommunityMember: (state) => (id: string) =>
      !!state.communities.find((c) => c.id === id)?.isMember,
    communityMembers: () => (community: Community) => community.membersCount,
    myCommunities: (state): Community[] => state.communities.filter((c) => c.isMember),
    /** Comunidades pro seu tipo de objetivo que você ainda não participa. */
    suggestedCommunities: (state) => (myGoals: string[]) =>
      state.communities.filter((c) => !c.isMember && c.goals.some((g) => myGoals.includes(g))),

    // --- Grupos ----------------------------------------------------------------
    groupById: (state) => (id: string) => state.groups.find((g) => g.id === id) ?? null,
    groupByCode: (state) => (code: string) =>
      state.groups.find((g) => g.inviteCode && g.inviteCode === code) ?? null,
    roleIn:
      () =>
      (group: StudyGroup): GroupRole =>
        group.admins.includes(ME_ID)
          ? 'admin'
          : group.members.includes(ME_ID)
            ? 'member'
            : group.requests.includes(ME_ID)
              ? 'requested'
              : 'none',
    myGroups: (state) => state.groups.filter((g) => g.members.includes(ME_ID)),
    /** Grupos que você não participa (os fechados aparecem, mas pedem pra entrar). */
    discoverGroups: (state) => state.groups.filter((g) => !g.members.includes(ME_ID)),
    groupsInCommunity: (state) => (communityId: string) =>
      state.groups.filter((g) => g.communityId === communityId),
    /** Pedidos pendentes nos grupos que você administra. */
    pendingRequests: (state) =>
      state.groups
        .filter((g) => g.admins.includes(ME_ID))
        .reduce((total, g) => total + g.requests.length, 0),
  },

  actions: {
    applyGroups(bundle: GroupBundle): StudyGroup[] {
      useSocialStore().mergePeople(bundle.people)
      return bundle.groups.map((raw) => {
        const group = toGroup(raw)
        const index = this.groups.findIndex((g) => g.id === group.id)
        if (index >= 0) this.groups[index] = group
        else this.groups.push(group)
        return group
      })
    },

    async hydrate(): Promise<void> {
      await Promise.all([this.loadCommunities(), this.loadGroups()])
      this.loaded = true
    },

    /** "Tentar de novo" das telas de grupos e comunidades. */
    retry(): Promise<void> {
      return this.hydrate()
    },

    async loadCommunities(): Promise<void> {
      try {
        const data = await socialApi.communities()
        useSocialStore().mergePeople(data.people)
        this.communities = data.communities
        this.failed.communities = false
      } catch {
        this.failed.communities = true
      }
    },

    /** BR-SOCIAL-015: o servidor valida (limite, ícone, texto) e põe a conta como moderadora. */
    async createCommunity(input: {
      name: string
      description: string
      icon: string
      goals: string[]
      rules: string[]
    }): Promise<{ ok: true; community: Community } | { ok: false; error: string }> {
      try {
        const data = await socialApi.createCommunity(input)
        useSocialStore().mergePeople(data.people)
        this.communities = data.communities
        return { ok: true, community: data.community }
      } catch (error) {
        return { ok: false, error: errorMessage(error, 'Não deu pra criar a comunidade.') }
      }
    },

    async loadGroups(): Promise<void> {
      try {
        const data = await socialApi.groups()
        this.groups = []
        this.applyGroups(data)
        this.failed.groups = false
      } catch {
        this.failed.groups = true
      }
    },

    async loadGroup(id: string): Promise<StudyGroup | null> {
      try {
        const group = this.applyGroups(await socialApi.group(id))[0] ?? null
        this.failed[`group:${id}`] = false
        return group
      } catch (error) {
        // 404 = grupo não existe; o resto é falha de carga.
        this.failed[`group:${id}`] = !(error instanceof ApiError && error.status === 404)
        return null
      }
    },

    async joinCommunity(id: string): Promise<void> {
      const community = this.communityById(id)
      if (!community || community.isMember) return
      community.isMember = true
      community.membersCount += 1
      try {
        await socialApi.setCommunityMember(id, true)
      } catch {
        community.isMember = false
        community.membersCount -= 1
      }
    },

    async leaveCommunity(id: string): Promise<void> {
      const community = this.communityById(id)
      if (!community?.isMember) return
      community.isMember = false
      community.membersCount -= 1
      try {
        await socialApi.setCommunityMember(id, false)
      } catch {
        community.isMember = true
        community.membersCount += 1
      }
    },

    /** Cria com você como admin (validação no backend). */
    async createGroup(
      input: NewGroupInput,
    ): Promise<{ ok: true; group: StudyGroup } | { ok: false; error: string }> {
      try {
        const [group] = this.applyGroups(await socialApi.createGroup({ ...input }))
        void useMessagesStore().load()
        return group ? { ok: true, group } : { ok: false, error: 'Não deu pra criar o grupo.' }
      } catch (error) {
        return { ok: false, error: errorMessage(error, 'Não deu pra criar o grupo.') }
      }
    },

    /** Aberto: entra direto. Fechado: vira pedido pros admins. */
    async joinGroup(id: string): Promise<void> {
      try {
        await socialApi.joinGroup(id)
      } finally {
        await this.loadGroup(id)
        void useMessagesStore().load()
      }
    },

    async cancelRequest(id: string): Promise<void> {
      try {
        await socialApi.cancelGroupRequest(id)
      } finally {
        await this.loadGroup(id)
      }
    },

    /** Dados do convite (pra mostrar o grupo antes de entrar). */
    async loadInvite(code: string): Promise<StudyGroup | null> {
      try {
        return this.applyGroups(await socialApi.invite(code))[0] ?? null
      } catch {
        return null
      }
    },

    /** Link de convite entra direto, mesmo em grupo fechado. */
    async joinByCode(code: string): Promise<StudyGroup | null> {
      try {
        const [group] = this.applyGroups(await socialApi.joinByInvite(code))
        void useMessagesStore().load()
        return group ?? null
      } catch {
        return null
      }
    },

    /** Único admin não sai (o backend recusa com a explicação). */
    async leaveGroup(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
      try {
        await socialApi.leaveGroup(id)
        await this.loadGroup(id)
        void useMessagesStore().load()
        return { ok: true }
      } catch (error) {
        return { ok: false, error: errorMessage(error, 'Não deu pra sair do grupo.') }
      }
    },

    async deleteGroup(id: string): Promise<boolean> {
      try {
        await socialApi.deleteGroup(id)
        this.groups = this.groups.filter((g) => g.id !== id)
        useSocialStore().removePostsIn({ type: 'group', id })
        void useMessagesStore().load()
        return true
      } catch {
        return false
      }
    },

    async approveRequest(groupId: string, personId: string): Promise<void> {
      try {
        await socialApi.respondGroupRequest(groupId, personId, true)
      } finally {
        await this.loadGroup(groupId)
      }
    },

    async declineRequest(groupId: string, personId: string): Promise<void> {
      try {
        await socialApi.respondGroupRequest(groupId, personId, false)
      } finally {
        await this.loadGroup(groupId)
      }
    },

    async removeMember(groupId: string, personId: string): Promise<void> {
      try {
        await socialApi.removeGroupMember(groupId, personId)
      } finally {
        await this.loadGroup(groupId)
      }
    },

    /** Foto/capa do grupo: só admin (o backend confere). */
    async updateGroupImages(
      groupId: string,
      images: { avatarUrl?: string | null; coverUrl?: string | null },
    ): Promise<{ ok: true } | { ok: false; error: string }> {
      try {
        this.applyGroups(await socialApi.updateGroupImages(groupId, images))
        return { ok: true }
      } catch (error) {
        // Moderação de imagem: o servidor explica o motivo e a penalidade.
        return {
          ok: false,
          error: isModerationError(error)
            ? error.message
            : 'Não foi possível salvar a imagem agora. Tente de novo.',
        }
      }
    },
  },
})
