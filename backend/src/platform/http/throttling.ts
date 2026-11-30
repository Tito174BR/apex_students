// Limites de requisições (por IP, por minuto, salvo indicação). A regra geral cobre
// qualquer rota; as específicas apertam o que custa caro ou pode virar spam. Os
// valores aguentam uma sala de aula inteira atrás do mesmo IP (NAT); contra abuso de
// verdade valem também os limites por conta do Core (tokens, perguntas, flashcards).
export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;

export const GLOBAL_LIMIT = { limit: 300, ttl: MINUTE_MS } as const;

export const ROUTE_LIMITS = {
  tutorMessage: { default: { limit: 60, ttl: MINUTE_MS } },
  socialPost: { default: { limit: 30, ttl: MINUTE_MS } },
  socialComment: { default: { limit: 60, ttl: MINUTE_MS } },
  socialMessage: { default: { limit: 120, ttl: MINUTE_MS } },
  socialReport: { default: { limit: 30, ttl: MINUTE_MS } },
  groupCreate: { default: { limit: 10, ttl: HOUR_MS } },
  imageUpload: { default: { limit: 20, ttl: MINUTE_MS } },
  flashcardCreate: { default: { limit: 60, ttl: MINUTE_MS } },
  // Cada questionário novo pode chamar a IA; o teto de IA e de corações por conta fica no Core.
  studyQuiz: { default: { limit: 120, ttl: MINUTE_MS } },
  // Web Vitals: no máximo um envio por página vista; uma sala atrás do mesmo IP cabe folgada.
  webVitals: { default: { limit: 120, ttl: MINUTE_MS } },
  feedback: { default: { limit: 10, ttl: HOUR_MS } },
  supportTicket: { default: { limit: 5, ttl: HOUR_MS } },
  // Envio de arquivo para importar conteúdo; o teto diário por conta fica no Core (BR-IMPORT-002).
  contentImport: { default: { limit: 20, ttl: HOUR_MS } },
  // Arquivo anexado ao chat do tutor (BR-AI-015): só lê o texto; folga para uma sala atrás do mesmo IP.
  tutorAttachment: { default: { limit: 120, ttl: HOUR_MS } },
  // A tela consulta a situação a cada 2 s; uma sala inteira atrás do mesmo IP não pode esbarrar no limite geral.
  contentImportStatus: { default: { limit: 1200, ttl: MINUTE_MS } },
  // Fotos e capas: cache longo no navegador, então este teto só pega robô, não uma sala de aula.
  mediaFile: { default: { limit: 1200, ttl: MINUTE_MS } },
} as const;
