import type { SQLiteDatabase } from 'expo-sqlite';
import { withDataAccess, mutate } from './habits';

export type Activity = {
  id: number;
  title: string;
  completed: boolean;
  createdAt: string;
};

type ActivityRow = Omit<Activity, 'completed'> & { completed: number };
type ActivityDatabase = Pick<SQLiteDatabase, 'getAllAsync' | 'runAsync'>;

export const MAX_TITLE_LENGTH = 120;

export const listActivities = (db: ActivityDatabase) => withDataAccess(() => listActivitiesImpl(db));
export const createActivity = (db: ActivityDatabase, title: string) => mutate(() => createActivityImpl(db, title));
export const setActivityCompleted = (db: ActivityDatabase, id: number, completed: boolean) => mutate(() => setActivityCompletedImpl(db, id, completed));
async function listActivitiesImpl(db: ActivityDatabase): Promise<Activity[]> {
  const rows = await db.getAllAsync<ActivityRow>(
    'SELECT id, title, completed, created_at AS createdAt FROM activities ORDER BY id DESC',
  );
  return rows.map((row) => ({ ...row, completed: row.completed === 1 }));
}

async function createActivityImpl(db: ActivityDatabase, title: string): Promise<void> {
  const normalizedTitle = title.trim();
  if (!normalizedTitle || normalizedTitle.length > MAX_TITLE_LENGTH) {
    throw new Error('Escribe una actividad de entre 1 y 120 caracteres.');
  }
  await db.runAsync('INSERT INTO activities (title) VALUES (?)', normalizedTitle);
}

async function setActivityCompletedImpl(
  db: ActivityDatabase,
  id: number,
  completed: boolean,
): Promise<void> {
  const result = await db.runAsync(
    'UPDATE activities SET completed = ? WHERE id = ?',
    completed ? 1 : 0,
    id,
  );
  if (result.changes !== 1) {
    throw new Error('La actividad ya no existe. Vuelve a cargar la lista.');
  }
}
