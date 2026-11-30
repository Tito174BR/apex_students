import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/platform/http/configure-app.js';

describe('AppController (e2e)', () => {
  let app: INestApplication;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  it('/api/v1/health (GET)', () => {
    return request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200)
      .expect({
        status: 'ok',
        service: 'app-estudantes-api',
        apiVersion: 'v1',
      });
  });

  it('/api/v1/study/next-activity applies deterministic policy', () => {
    return request(app.getHttpServer())
      .post('/api/v1/study/next-activity')
      .send({
        mastery: 0.9,
        retention: 0.4,
        prerequisiteMastery: 0.8,
        misconceptionCount: 0,
        reviewDue: false,
      })
      .expect(200)
      .expect(({ body }) => {
        expect(body.activity).toBe('REVIEW');
        expect(body.policy).toBe('KAIRYA_STUDY_V1');
      });
  });

  it('/api/v1/study/retention-forecast compares future scenarios', () => {
    return request(app.getHttpServer())
      .post('/api/v1/study/retention-forecast')
      .send({ mastery: 0.6, retention: 0.7, daysUntilGoal: 30 })
      .expect(200)
      .expect(({ body }) => {
        expect(body.policy).toBe('KAIRYA_RETENTION_V1');
        expect(body.projections).toHaveLength(3);
        expect(body.projections[2].points.at(-1).retention).toBeGreaterThan(
          body.projections[0].points.at(-1).retention,
        );
      });
  });

  it('/api/v1/learning: roteiro da sessão e progresso do assunto', async () => {
    const topic = {
      id: 'matematica:regra-de-tres',
      topic: 'Regra de três',
      discipline: 'Matemática',
    };
    const plan = await request(app.getHttpServer())
      .post('/api/v1/learning/session-plan')
      .send({
        method: 'active-recall',
        topic,
        completedSessions: 0,
        entry: 'ADVANCED',
      })
      .expect(200);
    expect(
      plan.body.steps.some((step: { kind: string }) => step.kind === 'THEORY'),
    ).toBe(false);

    await request(app.getHttpServer())
      .post('/api/v1/learning/session-outcome')
      .send({
        previous: null,
        outcome: {
          topicId: topic.id,
          completedAt: '2026-10-09T12:00:00.000Z',
          correct: 4,
          total: 5,
          guessed: 1,
          confidence: 3,
        },
      })
      .expect(200)
      .expect(({ body }) => {
        expect(body.status).toBe('LEARNING');
        expect(body.nextReviewAt).toBe('2026-10-10T12:00:00.000Z');
      });
  });

  it('/api/v1/learning/diagnostic/placement aplica a regra determinística', () => {
    return request(app.getHttpServer())
      .post('/api/v1/learning/diagnostic/placement')
      .send({
        kind: 'ANSWERED',
        answers: [
          {
            difficulty: 1,
            outcome: 'CORRECT',
            guessed: false,
            source: 'REAL_EXAM',
          },
          {
            difficulty: 2,
            outcome: 'CORRECT',
            guessed: false,
            source: 'REAL_EXAM',
          },
          {
            difficulty: 3,
            outcome: 'CORRECT',
            guessed: false,
            source: 'REAL_EXAM',
          },
        ],
      })
      .expect(200)
      .expect(({ body }) => {
        expect(body.entry).toBe('ADVANCED');
        expect(body.reliability).toBe('NORMAL');
      });
  });

  it('/api/v1/learning: trilha e resumo de progresso', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/learning/path')
      .send({
        topics: [
          {
            id: 'matematica:regra-de-tres',
            topic: 'Regra de três',
            discipline: 'Matemática',
            disciplineId: 'matematica',
          },
        ],
        now: '2026-10-10T12:00:00.000Z',
      })
      .expect(200)
      .expect(({ body }) => {
        expect(body.nextTopicId).toBe('matematica:regra-de-tres');
      });

    await request(app.getHttpServer())
      .post('/api/v1/learning/progress-summary')
      .send({
        history: [],
        now: '2026-10-10T12:00:00.000Z',
        timezoneOffsetMinutes: -180,
      })
      .expect(200)
      .expect(({ body }) => {
        expect(body.sessions).toBe(0);
        expect(body.daily).toHaveLength(112);
      });
  });

  it('/api/v1/social: valida perfil e calcula conquistas', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/social/profile/validate')
      .send({
        headline: '  Oi  ',
        links: [{ label: 'X', url: 'javascript:alert(1)' }],
      })
      .expect(200)
      .expect(({ body }) => {
        expect(body.ok).toBe(false);
        expect(body.errors.links).toBeDefined();
      });

    await request(app.getHttpServer())
      .post('/api/v1/social/achievements')
      .send({
        sessions: 1,
        totalMinutes: 30,
        bestStreak: 1,
        masteredTopics: 0,
        questions: 0,
        errorsLogged: 0,
      })
      .expect(200)
      .expect(({ body }) => {
        expect(body.items[0].unlocked).toBe(true);
      });
  });

  it('/api/v1/onboarding: não inventa trilha sem catálogo publicado', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/onboarding/courses?level=tecnico')
      .expect(200)
      .expect({ items: [] });
    await request(app.getHttpServer())
      .post('/api/v1/onboarding/curriculum')
      .send({
        goal: 'tecnico',
      })
      .expect(503);
  });

  it('/api/v1/onboarding/objectives/validate: exige plano autenticado', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/onboarding/objectives/validate')
      .send({
        existing: [],
        candidate: { goal: 'tecnico', focusId: 'qualquer' },
        plan: 'apex',
      })
      .expect(401);
  });

  afterEach(async () => {
    await app.close();
  });

  it('responde com cabeçalhos de segurança e sem anunciar o framework', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBeDefined();
    expect(res.headers['strict-transport-security']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('/api/v1/health/ready informa a prontidão (sem banco em teste = disabled)', () => {
    return request(app.getHttpServer())
      .get('/api/v1/health/ready')
      .expect(200)
      .expect(({ body }) => {
        expect(body.status).toBe('ok');
        expect(['up', 'disabled']).toContain(body.database);
      });
  });

  it('aceita corpo de até 1 MB (capa de perfil) e recusa acima disso com 413', async () => {
    const big = (chars: number) => ({ credential: 'x'.repeat(chars) });
    const accepted = await request(app.getHttpServer())
      .post('/api/v1/auth/google')
      .send(big(600_000));
    expect(accepted.status).not.toBe(413);
    await request(app.getHttpServer())
      .post('/api/v1/auth/google')
      .send(big(1_200_000))
      .expect(413);
  });

  it('limita requisições por rota: passado o limite, responde 429', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 25; i += 1) {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/captcha/verify')
        .send({ token: 'x' });
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 20).every((status) => status !== 429)).toBe(true);
    expect(statuses.slice(20)).toContain(429);
  });

  it('o healthcheck não conta no limite de requisições', async () => {
    for (let i = 0; i < 330; i += 1) {
      const res = await request(app.getHttpServer()).get('/api/v1/health');
      if (res.status !== 200)
        throw new Error(`falhou na requisição ${i}: ${res.status}`);
    }
  }, 30_000);

  it('as rotas de cada módulo estão registradas (exigem login, não dão 404)', async () => {
    // Um módulo esquecido no AppModule responde 404; registrado, a rota pede autenticação (401).
    const protegidas: [string, string][] = [
      ['post', '/api/v1/feedback'],
      ['get', '/api/v1/admin/overview'],
      ['get', '/api/v1/admin/users'],
      ['get', '/api/v1/admin/dashboard'],
      ['get', '/api/v1/admin/analytics/signups'],
      ['get', '/api/v1/admin/drilldown/general.requests'],
      ['get', '/api/v1/admin/support/tickets'],
      ['get', '/api/v1/users/me/flashcards'],
      ['get', '/api/v1/users/me/ai-usage'],
      ['get', '/api/v1/users/me/ai-hearts'],
      ['post', '/api/v1/auth/email/resend'],
      ['post', '/api/v1/study/decisions'],
      ['post', '/api/v1/study/misconceptions'],
    ];
    for (const [method, path] of protegidas) {
      const res = await request(app.getHttpServer())[method as 'get' | 'post'](
        path,
      );
      expect(res.status, `${method.toUpperCase()} ${path}`).toBe(401);
    }
  });

  it('o contato público do suporte está registrado e valida o corpo (400, não 404)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/support/tickets')
      .send({});
    expect(res.status).toBe(400);
  });
});
