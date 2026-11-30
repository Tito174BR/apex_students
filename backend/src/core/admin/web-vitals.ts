// Web Vitals dos navegadores (BR-ADMIN-008): LCP, INP e CLS medidos pelo app de quem usa, enviados
// sem nenhum dado da pessoa. Como a latência da API, ficam na memória de cada réplica pelas últimas
// 24 h; o painel mostra o p75 (o valor que 75% das visitas alcançam ou superam), como o Google faz.

export const WEB_VITALS = ['LCP', 'INP', 'CLS'] as const;
export type WebVital = (typeof WEB_VITALS)[number];

/** Faixas do Google: até `warn` é bom, a partir de `critical` é ruim (LCP e INP em ms). */
export const WEB_VITAL_THRESHOLDS: Record<
  WebVital,
  { warn: number; critical: number }
> = {
  LCP: { warn: 2_500, critical: 4_000 },
  INP: { warn: 200, critical: 500 },
  CLS: { warn: 0.1, critical: 0.25 },
};

const MAX_VALUE: Record<WebVital, number> = {
  LCP: 120_000,
  INP: 60_000,
  CLS: 50,
};
const WINDOW_MS = 24 * 60 * 60_000;
/** Teto de amostras por métrica: a memória não cresce com o tráfego. */
export const WEB_VITAL_MAX_SAMPLES = 5_000;

export interface WebVitalSample {
  name: WebVital;
  value: number;
}

/** Até 3 medições por envio (uma de cada); qualquer coisa fora disso é recusada. */
export function validateWebVitals(body: unknown): WebVitalSample[] {
  const list = Array.isArray(body) ? body : [body];
  if (list.length === 0 || list.length > WEB_VITALS.length)
    throw new Error('Envie de 1 a 3 medições.');
  return list.map((item) => {
    const { name, value } = (item ?? {}) as { name?: unknown; value?: unknown };
    if (!WEB_VITALS.includes(name as WebVital))
      throw new Error('Métrica desconhecida.');
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      value < 0 ||
      value > MAX_VALUE[name as WebVital]
    )
      throw new Error('Valor fora da faixa.');
    return { name: name as WebVital, value };
  });
}

export class WebVitalsMetrics {
  private readonly samples = new Map<WebVital, { at: number; value: number }[]>(
    WEB_VITALS.map((name) => [name, []]),
  );

  record(sample: WebVitalSample, at: number): void {
    const list = this.samples.get(sample.name)!;
    list.push({ at, value: sample.value });
    if (list.length > WEB_VITAL_MAX_SAMPLES) list.shift();
  }

  /** p75 e quantidade de medições das últimas 24 h; `null` sem medição. */
  p75(name: WebVital, now: number): { value: number; count: number } | null {
    const recent = this.samples
      .get(name)!
      .filter((sample) => now - sample.at <= WINDOW_MS)
      .map((sample) => sample.value)
      .sort((a, b) => a - b);
    if (recent.length === 0) return null;
    return {
      value: recent[Math.ceil(recent.length * 0.75) - 1]!,
      count: recent.length,
    };
  }
}
