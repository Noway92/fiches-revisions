// Validation stricte des noms de fichiers schémas HTML servis sous /schemas/<slug>.
export const SCHEMA_SLUG_REGEX = /^[a-z0-9][a-z0-9_-]*\.html$/i;

export function estSlugSchemaValide(value: string): boolean {
  return SCHEMA_SLUG_REGEX.test(value);
}
