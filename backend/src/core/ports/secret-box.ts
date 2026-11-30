/** Cifra segredos guardados no banco (segredo TOTP). A chave fica fora do banco. */
export interface SecretBox {
  seal(plain: string): string;
  open(sealed: string): string;
}

export const SECRET_BOX = Symbol('SECRET_BOX');
