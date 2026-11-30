import { describe, expect, it } from 'vitest';
import {
  statusAfterMessage,
  ticketDueAt,
  ticketPriority,
  validateReply,
  validateTicket,
  validateTicketStatus,
} from './support-ticket.js';

const valid = {
  name: '  Ana   Souza ',
  email: ' ANA@Exemplo.com ',
  category: 'conta',
  subject: ' Não consigo entrar ',
  message: 'Meu login não funciona desde ontem.',
};

describe('validateTicket', () => {
  it('normaliza nome, e-mail, título e mensagem', () => {
    expect(validateTicket(valid)).toEqual({
      name: 'Ana Souza',
      email: 'ana@exemplo.com',
      category: 'conta',
      subject: 'Não consigo entrar',
      message: 'Meu login não funciona desde ontem.',
    });
  });

  it.each([
    [{ name: 'A' }, 'nome'],
    [{ email: 'sem-arroba' }, 'e-mail'],
    [{ category: 'spam' }, 'assunto'],
    [{ subject: 'ab' }, 'título'],
    [{ message: 'curta' }, 'um pouco mais'],
    [{ message: 'x'.repeat(4_001) }, 'até 4000'],
  ])('recusa %j', (patch, text) => {
    expect(() => validateTicket({ ...valid, ...patch })).toThrow(text);
  });

  it('colapsa linhas em branco demais mas mantém parágrafos', () => {
    const ticket = validateTicket({
      ...valid,
      message: 'Primeira linha aqui.\n\n\n\nSegunda linha aqui.',
    });
    expect(ticket.message).toBe('Primeira linha aqui.\n\nSegunda linha aqui.');
  });
});

describe('resposta, situação, prazo e prioridade', () => {
  it('valida a resposta', () => {
    expect(validateReply('  Olá!  ')).toBe('Olá!');
    expect(() => validateReply(' ')).toThrow('Escreva');
    expect(() => validateReply('x'.repeat(4_001))).toThrow('até 4000');
  });

  it('valida a situação', () => {
    expect(validateTicketStatus('RESOLVED')).toBe('RESOLVED');
    expect(() => validateTicketStatus('x')).toThrow('inválida');
  });

  it('só LGPD tem prazo, de 15 dias', () => {
    const now = new Date('2026-11-16T12:00:00Z');
    expect(ticketDueAt('conta', now)).toBeNull();
    expect(ticketDueAt('lgpd', now)?.toISOString()).toBe(
      '2026-12-01T12:00:00.000Z',
    );
  });

  it('LGPD e Apex são prioritários', () => {
    expect(ticketPriority({ category: 'lgpd', plan: null })).toBe('HIGH');
    expect(ticketPriority({ category: 'bug', plan: 'apex' })).toBe('HIGH');
    expect(ticketPriority({ category: 'bug', plan: 'pro' })).toBe('NORMAL');
    expect(ticketPriority({ category: 'bug', plan: null })).toBe('NORMAL');
  });

  it('resposta da equipe espera a pessoa; a dela reabre', () => {
    expect(statusAfterMessage('ADMIN')).toBe('WAITING_USER');
    expect(statusAfterMessage('USER')).toBe('OPEN');
  });
});
