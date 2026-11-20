import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/platform/http/configure-app.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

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
      .expect(({ body }: { body: Record<string, unknown> }) => {
        expect(body).toMatchObject({
          service: 'app-estudantes-api',
          apiVersion: 'v1',
        });
        // Without a reachable database the API stays up but reports degraded.
        expect(body.status).toBe(body.database === 'ok' ? 'ok' : 'degraded');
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

  it('/api/v1/auth/register requires the database context', () => {
    return request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Ana', email: 'ana@example.com', password: 'senha-segura' })
      .expect(503);
  });

  afterEach(async () => {
    await app.close();
  });
});
