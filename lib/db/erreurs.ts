export class ErreurConflit extends Error {
  readonly code = "CONFLIT";

  constructor(message: string) {
    super(message);
    this.name = "ErreurConflit";
  }
}

export class ErreurIntrouvable extends Error {
  readonly code = "INTROUVABLE";

  constructor(message: string) {
    super(message);
    this.name = "ErreurIntrouvable";
  }
}

export function codeErreurPostgres(erreur: unknown): string | undefined {
  if (typeof erreur === "object" && erreur !== null && "code" in erreur) {
    const code = (erreur as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}
