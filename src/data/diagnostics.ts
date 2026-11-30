import { BusinessError } from './errors';
/** Add operation context without discarding native messages, stacks or causes. No data rows are logged. */
export class DatabaseStageError extends Error {
  constructor(public readonly stage: string, cause: unknown) {
    super('Fallo en ' + stage, { cause });
    this.name = 'DatabaseStageError';
  }
}
export async function atStage<T>(stage: string, task: () => Promise<T>): Promise<T> {
  try { return await task(); } catch (cause) { throw new DatabaseStageError(stage, cause); }
}
export function failureDetails(cause: unknown): string {
  const parts: string[] = [];
  const visited = new Set<unknown>();
  const pending = [cause];
  while (pending.length) {
    const current = pending.shift();
    if (current == null || visited.has(current)) continue;
    visited.add(current);
    if (current instanceof Error) {
      parts.push(current.stack ?? current.name + ': ' + current.message);
      if (current instanceof AggregateError) pending.unshift(...current.errors.filter(error => error !== current.cause));
      pending.unshift(current.cause);
    } else {
      // Select error fields only; never stringify arbitrary records/parameters.
      const error = current as { name?: unknown; message?: unknown; code?: unknown; cause?: unknown };
      parts.push(typeof current === 'string' ? current : [error.name, error.message, error.code].filter(v => typeof v === 'string' || typeof v === 'number').join(': ') || 'Error sin mensaje');
      pending.unshift(error.cause);
    }
  }
  return parts.join('\n\nCausa:\n');
}

export function businessFailure(cause: unknown): BusinessError | null {
  const visited = new Set<unknown>();
  while (cause instanceof DatabaseStageError && !visited.has(cause)) { visited.add(cause); cause = cause.cause; }
  return cause instanceof BusinessError ? cause : null;
}
