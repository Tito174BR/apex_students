// Nome, ícone e link de onde uma publicação foi feita (comunidade ou grupo).
import { useGroupsStore } from '@/stores/groups'
import type { PostPlace } from '@/types/social'

export function usePostPlace() {
  const groups = useGroupsStore()

  function placeInfo(place: PostPlace | null | undefined) {
    if (!place) return null
    if (place.type === 'community') {
      const community = groups.communityById(place.id)
      return community
        ? { label: community.name, icon: community.icon, path: `/c/${community.slug}` }
        : null
    }
    const group = groups.groupById(place.id)
    return group
      ? { label: group.name, icon: 'bi-person-workspace', path: `/grupos/${group.id}` }
      : null
  }

  /** Codifica pra <select>: "" (feed geral), "community:id" ou "group:id". */
  function placeValue(place: PostPlace | null | undefined): string {
    return place ? `${place.type}:${place.id}` : ''
  }

  function parsePlace(value: string): PostPlace | null {
    const [type, id] = value.split(':')
    return (type === 'community' || type === 'group') && id ? { type, id } : null
  }

  return { placeInfo, placeValue, parsePlace }
}
