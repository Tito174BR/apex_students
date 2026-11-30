// Publicação aberta como modal sobre a página atual, com o id na URL
// (?post=id). Assim o "voltar" do navegador fecha o modal e o link pode ser
// copiado; o link compartilhável "limpo" é /p/:id (PostView).
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

export function usePostModal() {
  const route = useRoute()
  const router = useRouter()

  const openPostId = computed(() =>
    typeof route.query.post === 'string' ? route.query.post : null,
  )

  function openPost(id: string): void {
    void router.push({ query: { ...route.query, post: id } })
  }

  function closePost(): void {
    const query = { ...route.query }
    delete query.post
    // Aberto daqui (a entrada anterior é a mesma página sem o post): volta,
    // pra não deixar o modal no histórico. Veio por link: só tira o ?post.
    const back = (window.history.state as { back?: string } | null)?.back
    if (back === router.resolve({ query }).fullPath) router.back()
    else void router.replace({ query })
  }

  return { openPostId, openPost, closePost }
}

export function postLink(id: string): string {
  return `${window.location.origin}/p/${id}`
}
