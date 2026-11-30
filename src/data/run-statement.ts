import type { SQLiteDatabase, SQLiteBindValue } from 'expo-sqlite';

type Database = Pick<SQLiteDatabase, 'runAsync'> & Partial<Pick<SQLiteDatabase, 'prepareAsync'>>;
/** SDK runAsync finalizes in finally; a cleanup failure can replace the useful execution error. */
export async function runStatement(db: Database, sql: string, ...values: SQLiteBindValue[]) {
  if (!db.prepareAsync) return db.runAsync(sql, ...values); // Existing Node adapter has no native statement lifecycle.
  const statement = await db.prepareAsync(sql);
  let result;
  try { result = await statement.executeAsync(...values); }
  catch (execution) {
    try { await statement.finalizeAsync(); }
    catch (finalization) {
      throw new AggregateError([execution, finalization], execution instanceof Error ? execution.message : 'No se pudo ejecutar la operación SQLite.', { cause: execution });
    }
    throw execution;
  }
  // If execution succeeded, a cleanup error remains a real failure; never report fabricated success.
  await statement.finalizeAsync();
  return result;
}
