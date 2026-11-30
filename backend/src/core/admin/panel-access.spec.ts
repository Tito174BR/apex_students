import {
  PANEL_AREAS,
  canGrantPanelAccess,
  panelAreasOf,
  validatePanelAreas,
} from './panel-access.js';

const active = { status: 'ACTIVE', emailVerifiedAt: '2026-01-01T00:00:00Z' };

describe('panel access (BR-ADMIN-007)', () => {
  it('ADMIN tem todas as áreas; os demais só as liberadas e conhecidas', () => {
    expect(panelAreasOf({ ...active, role: 'ADMIN' }, [])).toEqual([
      ...PANEL_AREAS,
    ]);
    expect(
      panelAreasOf({ ...active, role: 'STUDENT' }, ['support', 'x', 'users']),
    ).toEqual(['users', 'support']);
    expect(panelAreasOf({ ...active, role: 'STUDENT' }, [])).toEqual([]);
  });

  it('conta suspensa ou sem e-mail confirmado não entra, nem sendo ADMIN', () => {
    expect(
      panelAreasOf({ ...active, role: 'ADMIN', status: 'SUSPENDED' }, []),
    ).toEqual([]);
    expect(
      panelAreasOf(
        { role: 'STUDENT', status: 'ACTIVE', emailVerifiedAt: null },
        ['users'],
      ),
    ).toEqual([]);
  });

  it('valida a lista de áreas', () => {
    expect(validatePanelAreas(['users', 'users', 'audit'])).toEqual([
      'users',
      'audit',
    ]);
    expect(validatePanelAreas([])).toEqual([]);
    expect(() => validatePanelAreas(['root'])).toThrow('inválida');
    expect(() => validatePanelAreas('users')).toThrow('inválida');
  });

  it('não deixa mexer no próprio acesso, em ADMIN ou em conta inativa', () => {
    const target = { id: 't', role: 'STUDENT', ...active };
    expect(canGrantPanelAccess({ actorId: 'a', target })).toEqual({ ok: true });
    expect(canGrantPanelAccess({ actorId: 't', target })).toMatchObject({
      reason: 'SELF',
    });
    expect(
      canGrantPanelAccess({
        actorId: 'a',
        target: { ...target, role: 'ADMIN' },
      }),
    ).toMatchObject({ reason: 'ADMIN' });
    expect(
      canGrantPanelAccess({
        actorId: 'a',
        target: { ...target, status: 'SUSPENDED' },
      }),
    ).toMatchObject({ reason: 'NOT_ACTIVE' });
  });
});
