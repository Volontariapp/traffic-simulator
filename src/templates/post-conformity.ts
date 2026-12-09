/**
 * Regles de conformite d'un post envoye par le simulateur ou la rampe : un post doit pouvoir
 * passer pour celui d'un vrai benevole. Bornes reprises du formulaire de nativapp
 * (`PostFormScreen`, schema zod) ; le reste interdit les marqueurs techniques
 * (codes aleatoires, uuid, crochets, mots comme "charge" ou "fixture").
 */
export const POST_TITLE_MIN = 3;
export const POST_TITLE_MAX = 100;
export const POST_CONTENT_MIN = 10;
export const POST_CONTENT_MAX = 1000;

const FORBIDDEN_CHARS = /[[\]{}<>#_|\\`~^*=@]/u;
const CONTROL_CHARS = /\p{Cc}/u;
const TECHNICAL_WORDS = /\b(?:charge|fixture|load|test|debug|lorem|ipsum|placeholder|todo|null|undefined)\b/iu;

/** Un mot qui mele au moins deux lettres et deux chiffres ressemble a un code (AB12, 1a2b3c4d). */
function looksLikeCode(word: string): boolean {
  const digits = (word.match(/\d/gu) ?? []).length;
  const letters = (word.match(/\p{L}/gu) ?? []).length;
  return digits >= 2 && letters >= 2;
}

/** Problemes de conformite d'un titre (vide si le titre est conforme). */
export function titleIssues(title: string): string[] {
  const issues: string[] = [];
  const length = [...title].length;
  if (length < POST_TITLE_MIN || length > POST_TITLE_MAX) {
    issues.push(`longueur ${length} hors de ${POST_TITLE_MIN} a ${POST_TITLE_MAX}`);
  }
  if (title !== title.trim()) issues.push('espaces en debut ou fin');
  if (/\s{2,}/u.test(title)) issues.push('espaces multiples');
  if (CONTROL_CHARS.test(title)) issues.push('caractere de controle');
  if (FORBIDDEN_CHARS.test(title)) issues.push('caractere technique ([ ] { } < > # _ ...)');
  if (TECHNICAL_WORDS.test(title)) issues.push('mot technique (charge, fixture, test...)');
  const codes = title.split(/[^\p{L}\d]+/u).filter(looksLikeCode);
  if (codes.length > 0) issues.push(`code aleatoire (${codes.join(', ')})`);
  return issues;
}

/** Problemes de conformite d'un post (titre et texte). */
export function postIssues(post: { title: string; content: string }): string[] {
  const issues = titleIssues(post.title).map((issue) => `titre : ${issue}`);
  const length = [...post.content.trim()].length;
  if (length < POST_CONTENT_MIN || length > POST_CONTENT_MAX) {
    issues.push(`texte : longueur ${length} hors de ${POST_CONTENT_MIN} a ${POST_CONTENT_MAX}`);
  }
  return issues;
}

export class NonConformPostError extends Error {
  constructor(
    readonly title: string,
    readonly issues: readonly string[],
  ) {
    super(`Post non conforme "${title}" : ${issues.join(' ; ')}`);
    this.name = 'NonConformPostError';
  }
}

/** Leve `NonConformPostError` si le post n'est pas conforme : aucun post non conforme ne part. */
export function assertConformPost(post: { title: string; content: string }): void {
  const issues = postIssues(post);
  if (issues.length > 0) throw new NonConformPostError(post.title, issues);
}
