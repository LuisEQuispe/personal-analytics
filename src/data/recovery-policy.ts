import { BusinessError } from './errors';

export class MissingGenerationError extends Error {}
export class BackupIntegrityError extends BusinessError {}

export function assertEstablishedSchema(version: number | undefined) {
  if (!version || version < 1) throw new BackupIntegrityError('La base identificada está vacía o carece de esquema. Se conservan las copias; no se reinicializará.');
}

export function canRecoverGeneration(cause: unknown): boolean {
  if (cause instanceof MissingGenerationError || cause instanceof BackupIntegrityError) return true;
  if (!(cause instanceof Error)) return false;
  // Resource errors must not revert a valid newer dataset.
  return /database disk image is malformed|file is not a database/i.test(cause.message);
}

export function mayCreateOriginal(controlExists: boolean, originalExists: boolean, hasGenerations: boolean) {
  if (controlExists) return false;
  if (hasGenerations) throw new Error('Falta el control pero existen generaciones. Los archivos se conservan; no se abrirá ni creará una base anterior o vacía.');
  return !originalExists;
}
