import type { Sequelize, Transaction } from 'sequelize';
import { RlsDatabaseContext } from './rls-database-context.js';

describe('RlsDatabaseContext', () => {
  it('assume app_runtime e configura o usuário dentro da transação', async () => {
    const transaction = {} as Transaction;
    const query = vi.fn().mockResolvedValue([[], { rowCount: 0 }]);
    const transactionManager = vi.fn(
      async (operation: (value: Transaction) => Promise<unknown>) =>
        operation(transaction),
    );
    const sequelize = {
      query,
      transaction: transactionManager,
    } as unknown as Sequelize;
    const context = new RlsDatabaseContext(sequelize);

    await context.runAsUser(
      'b3fe2342-8a38-4ac4-ae98-72ece29f5c15',
      'STUDENT',
      async (client) => {
        await client.query('SELECT 1');
      },
    );

    expect(query.mock.calls.map(([sql]) => sql)).toEqual([
      'SET LOCAL ROLE app_runtime',
      "SELECT set_config('app.current_user_id', $1, true), set_config('app.current_role', $2, true), set_config('app.current_organization_id', $3, true)",
      'SELECT 1',
    ]);
    expect(query.mock.calls[1]?.[1]).toEqual({
      bind: ['b3fe2342-8a38-4ac4-ae98-72ece29f5c15', 'STUDENT', ''],
      transaction,
    });
    expect(transactionManager).toHaveBeenCalledOnce();
  });

  it('delega rollback ao transaction manager quando o repository falha', async () => {
    const transaction = {} as Transaction;
    const query = vi.fn().mockResolvedValue([[], { rowCount: 0 }]);
    const transactionManager = vi.fn(
      async (operation: (value: Transaction) => Promise<unknown>) =>
        operation(transaction),
    );
    const context = new RlsDatabaseContext({
      query,
      transaction: transactionManager,
    } as unknown as Sequelize);

    await expect(
      context.runAsService(async () => {
        throw new Error('database failure');
      }),
    ).rejects.toThrow('database failure');
    expect(transactionManager).toHaveBeenCalledOnce();
  });
});
