import {
  AuthInputError,
  normalizeEmail,
  usernameBase,
  validateAccountProfileUpdate,
  validateLogin,
  validateRegistration,
} from './auth-policy.js';

const valid = {
  name: 'Ana Estudante',
  email: ' ANA@EXEMPLO.COM ',
  password: 'senhaSegura123',
  passwordConfirmation: 'senhaSegura123',
  birthDate: '2000-01-01',
  acceptedTerms: true,
  termsVersion: 'v1',
};

describe('auth policy', () => {
  it('normaliza e valida o cadastro', () => {
    expect(
      validateRegistration(valid, 'v1', new Date('2026-10-15T00:00:00Z')),
    ).toEqual({
      name: 'Ana Estudante',
      email: 'ana@exemplo.com',
      password: 'senhaSegura123',
      birthDate: '2000-01-01',
      termsVersion: 'v1',
    });
  });

  it('rejeita senha divergente, termo antigo e nascimento futuro', () => {
    expect(() =>
      validateRegistration(
        { ...valid, passwordConfirmation: 'outraSenha1' },
        'v1',
      ),
    ).toThrow(AuthInputError);
    expect(() => validateRegistration(valid, 'v2')).toThrow('outdated');
    expect(() =>
      validateRegistration({ ...valid, birthDate: '2999-01-01' }, 'v1'),
    ).toThrow('past');
  });

  it('valida login sem alterar a senha', () => {
    expect(validateLogin({ email: ' A@B.COM ', password: '12345678' })).toEqual(
      {
        email: 'a@b.com',
        password: '12345678',
      },
    );
    expect(() => normalizeEmail('invalido')).toThrow('invalid email');
  });

  it('gera base de username normalizada', () => {
    expect(usernameBase('João da Silva')).toBe('joao_da_silva');
    expect(usernameBase('')).toBe('est_user');
  });

  it('normaliza a atualização de perfil e rejeita identificadores inválidos', () => {
    expect(
      validateAccountProfileUpdate({
        name: '  Ana Beatriz ',
        username: 'ANA_BEATRIZ',
        discriminator: '0042',
      }),
    ).toEqual({
      name: 'Ana Beatriz',
      username: 'ana_beatriz',
      discriminator: '0042',
    });
    expect(() => validateAccountProfileUpdate({})).toThrow(AuthInputError);
    expect(() =>
      validateAccountProfileUpdate({ username: 'inválido' }),
    ).toThrow('invalid username');
    expect(() => validateAccountProfileUpdate({ discriminator: '42' })).toThrow(
      'invalid discriminator',
    );
  });
});
