import { fileURLToPath } from 'node:url';
import { QueryTypes, Sequelize } from 'sequelize';
import { loadEnvironmentFiles } from '../config/load-environment.js';
import { normalizeEmail } from '../../core/identity/auth-policy.js';

/**
 * Promove (ou rebaixa) uma conta a admin. É o único caminho para criar admin (BR-ADMIN-001):
 * o painel não promove ninguém. Roda com a credencial de migração, fora da aplicação.
 *
 *   npm run admin:promote -- ana@exemplo.com
 *   npm run admin:promote -- ana@exemplo.com --demote
 *
 * A conta precisa existir, estar ativa e ter o e-mail confirmado.
 */
export async function setAdminRole(
  sequelize: Sequelize,
  rawEmail: string,
  makeAdmin: boolean,
): Promise<{ id: string; email: string; role: string } | null> {
  const email = normalizeEmail(rawEmail);
  return sequelize.transaction(async (transaction) => {
    // Sem o papel SERVICE a RLS esconde as contas e o UPDATE não acha ninguém (como no migrate.js).
    await sequelize.query(
      "SELECT set_config('app.current_role', 'SERVICE', true)",
      { transaction },
    );
    const rows = await sequelize.query<{
      id: string;
      email: string;
      role: string;
    }>(
      `UPDATE identity.users
          SET role = $2::identity.user_role, updated_at = now()
        WHERE lower(email) = $1 AND status = 'ACTIVE' AND email_verified_at IS NOT NULL
          AND role IN ('STUDENT', 'ADMIN')
        RETURNING id, email, role`,
      {
        bind: [email, makeAdmin ? 'ADMIN' : 'STUDENT'],
        type: QueryTypes.SELECT,
        transaction,
      },
    );
    const user = rows[0];
    if (!user) return null;
    await sequelize.query(
      `INSERT INTO platform.admin_actions (admin_id, action, target_type, target_id, reason)
       VALUES (NULL, $2, 'USER', $1, 'npm run admin:promote')`,
      {
        bind: [user.id, makeAdmin ? 'PROMOTE_ADMIN' : 'DEMOTE_ADMIN'],
        transaction,
      },
    );
    return user;
  });
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const email = args.find((arg) => !arg.startsWith('--'));
  const demote = args.includes('--demote');
  if (!email) {
    console.error('uso: npm run admin:promote -- <email> [--demote]');
    process.exitCode = 1;
    return;
  }
  const url = process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL;
  if (!url)
    throw new Error('DATABASE_MIGRATION_URL or DATABASE_URL is required');
  const sequelize = new Sequelize(url, { dialect: 'postgres', logging: false });
  try {
    const user = await setAdminRole(sequelize, email, !demote);
    if (!user) {
      console.error(
        'Nenhuma conta ativa e com e-mail confirmado encontrada para esse e-mail (contas da equipe não são alteradas aqui).',
      );
      process.exitCode = 1;
      return;
    }
    console.log(`${user.email} agora é ${user.role}.`);
  } finally {
    await sequelize.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  loadEnvironmentFiles();
  await main();
}
