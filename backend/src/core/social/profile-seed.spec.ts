import { socialProfileSeed } from './profile-seed.js';

const A = 'b3fe2342-8a38-4ac4-ae98-72ece29f5c15';
const B = '0d9c1f7e-1111-4222-8333-944455556666';

describe('socialProfileSeed', () => {
  it('mantém o handle próprio da conta', () => {
    expect(
      socialProfileSeed({
        id: A,
        name: ' Cristian ',
        username: 'cristian',
        discriminator: '0420',
      }),
    ).toEqual({
      name: 'Cristian',
      username: 'cristian',
      discriminator: '0420',
    });
  });

  it('contas sem handle (student#0000) recebem handles distintos derivados do id', () => {
    const a = socialProfileSeed({
      id: A,
      name: 'Ana',
      username: 'student',
      discriminator: '0000',
    });
    const b = socialProfileSeed({
      id: B,
      name: 'Bia',
      username: 'student',
      discriminator: '0000',
    });
    for (const seed of [a, b]) {
      expect(seed.username).toMatch(/^[a-z0-9_]{3,20}$/);
      expect(seed.discriminator).toMatch(/^[0-9]{4}$/);
    }
    expect(`${a.username}#${a.discriminator}`).not.toBe(
      `${b.username}#${b.discriminator}`,
    );
    expect(
      socialProfileSeed({
        id: A,
        name: 'Ana',
        username: 'student',
        discriminator: '0000',
      }),
    ).toEqual(a);
  });

  it('handle ausente ou fora do formato também é derivado do id', () => {
    for (const [username, discriminator] of [
      [null, null],
      ['Com Espaço', '0001'],
      ['ok_name', '12'],
    ] as const) {
      const seed = socialProfileSeed({
        id: A,
        name: 'X',
        username,
        discriminator,
      });
      expect(seed.username).toMatch(/^u[0-9a-f]{19}$/);
    }
  });

  it('nome vazio ou nulo usa o username; nome longo é cortado em 120', () => {
    expect(
      socialProfileSeed({
        id: A,
        name: '   ',
        username: 'cris',
        discriminator: '0001',
      }).name,
    ).toBe('cris');
    expect(
      socialProfileSeed({
        id: A,
        name: null,
        username: 'cris',
        discriminator: '0001',
      }).name,
    ).toBe('cris');
    expect(
      socialProfileSeed({
        id: A,
        name: 'x'.repeat(300),
        username: 'cris',
        discriminator: '0001',
      }).name,
    ).toHaveLength(120);
  });
});
