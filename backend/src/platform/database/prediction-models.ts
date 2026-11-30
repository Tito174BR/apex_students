// Operação manual do modelo de previsão de acerto (BR-STUDY-013):
//   node dist/platform/database/prediction-models.js train <versão>
//   node dist/platform/database/prediction-models.js promote <versão> <id-do-admin>
// `train` só grava CANDIDATE com as métricas; `promote` é a decisão humana.
import { fileURLToPath } from 'node:url';
import { Sequelize } from 'sequelize';
import { trainAndEvaluate } from '../../core/study/correctness-model.js';
import { PostgresPredictionModelRepository } from '../../infrastructure/learning/postgres-prediction-model.repository.js';
import { loadEnvironmentFiles } from '../config/load-environment.js';
import { RlsDatabaseContext } from './rls-database-context.js';

export async function runPredictionModels(
  args: readonly string[],
  repository: Pick<
    PostgresPredictionModelRepository,
    'trainingSamples' | 'saveCandidate' | 'promote'
  >,
): Promise<string> {
  const [command, version, adminId] = args;
  if (command === 'train' && version) {
    const report = trainAndEvaluate(
      await repository.trainingSamples(),
      version,
    );
    await repository.saveCandidate(report, null, 'npm run ml:model');
    const { model: _model, ...metrics } = report;
    return `Candidato ${version} gravado: ${JSON.stringify(metrics)}`;
  }
  if (command === 'promote' && version && adminId) {
    await repository.promote(version, adminId, 'npm run ml:model');
    return `Modelo ${version} ativo.`;
  }
  throw new Error('uso: train <versão> | promote <versão> <id-do-admin>');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  loadEnvironmentFiles();
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');
  const sequelize = new Sequelize(url, { dialect: 'postgres', logging: false });
  try {
    console.info(
      await runPredictionModels(
        process.argv.slice(2),
        new PostgresPredictionModelRepository(
          new RlsDatabaseContext(sequelize),
        ),
      ),
    );
  } finally {
    await sequelize.close();
  }
}
