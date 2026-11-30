// Projeção da conta em social.profiles, que exige nome (1–120), username
// (^[a-z0-9_]{3,20}$) e discriminador (4 dígitos) únicos em par. Contas sem
// handle próprio chegam da identidade como student#0000; gravar esse par para
// todas elas colide no índice único e derruba todas as rotas sociais. Nesse caso
// o handle social vem do id da conta, que é único.

export interface ProfileSeedInput {
  id: string;
  name: string | null | undefined;
  username: string | null | undefined;
  discriminator: string | null | undefined;
}

export interface SocialProfileSeed {
  name: string;
  username: string;
  discriminator: string;
}

const USERNAME = /^[a-z0-9_]{3,20}$/;
const DISCRIMINATOR = /^[0-9]{4}$/;
const FALLBACK_USERNAME = 'student';
const FALLBACK_DISCRIMINATOR = '0000';

function hasOwnHandle(username: string, discriminator: string): boolean {
  if (!USERNAME.test(username) || !DISCRIMINATOR.test(discriminator))
    return false;
  return !(
    username === FALLBACK_USERNAME && discriminator === FALLBACK_DISCRIMINATOR
  );
}

function handleFromId(id: string): { username: string; discriminator: string } {
  const hex = id.toLowerCase().replace(/[^0-9a-f]/g, '');
  // 'u' + 19 hex = 20 caracteres; o discriminador usa os 4 dígitos seguintes.
  const username = `u${hex.slice(0, 19).padEnd(2, '0')}`;
  const tail = parseInt(hex.slice(19, 23) || '0', 16) % 10000;
  return { username, discriminator: String(tail).padStart(4, '0') };
}

export function socialProfileSeed(input: ProfileSeedInput): SocialProfileSeed {
  const username = (input.username ?? '').trim();
  const discriminator = (input.discriminator ?? '').trim();
  const handle = hasOwnHandle(username, discriminator)
    ? { username, discriminator }
    : handleFromId(input.id);
  const name =
    (input.name ?? '').trim().slice(0, 120).trim() || handle.username;
  return { name, ...handle };
}
