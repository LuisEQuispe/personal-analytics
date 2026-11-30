/** Expected, actionable business rejection. Unexpected SQLite errors retain their stack. */
export class BusinessError extends Error {}

export function rethrowDuplicate(cause: unknown): never {
  const message = cause instanceof Error ? cause.message : '';
  if (message.includes('UNIQUE constraint failed: categories.name_key')) {
    throw new BusinessError('Ya existe una categoría con ese nombre.', { cause });
  }
  if (message.includes('UNIQUE constraint failed: habits.category_id, habits.title_key')) {
    throw new BusinessError('Ya existe un hábito con ese nombre en esta categoría, incluso entre los archivados.', { cause });
  }
  throw cause;
}
