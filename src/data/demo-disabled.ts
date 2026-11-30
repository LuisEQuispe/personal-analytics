// Build-time replacement for the synthetic generator in normal Metro bundles.
// Fail closed if a caller attempts to activate an unsupported data target.
export const DEFAULT_DEMO = undefined;
export function demoDatabaseName(_config: unknown): never {
  throw new Error('Configuración de aplicación incompatible. Los datos se conservan.');
}
export async function seedDemo(_db: unknown, _config: unknown): Promise<never> {
  throw new Error('Configuración de aplicación incompatible. Los datos se conservan.');
}
