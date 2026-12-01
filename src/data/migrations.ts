import type { SQLiteDatabase } from 'expo-sqlite';

export const DATABASE_VERSION = 7;

type MigrationDatabase = Pick<SQLiteDatabase, 'execAsync' | 'getFirstAsync' | 'getAllAsync' | 'withTransactionAsync'>;

export async function migrateDatabase(db: MigrationDatabase, targetVersion = DATABASE_VERSION): Promise<void> {
  if (!Number.isInteger(targetVersion) || targetVersion < 1 || targetVersion > DATABASE_VERSION) throw new Error('Versión de migración inválida.');
  const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let currentVersion = version?.user_version ?? 0;
  if (currentVersion > DATABASE_VERSION) {
    throw new Error('La base de datos pertenece a una versión más reciente de la aplicación.');
  }

  await db.execAsync('PRAGMA journal_mode = WAL;');
  if (currentVersion >= targetVersion) return;

  // Preserve migration 0→1 and its original schema; each subsequent step is atomic.
  if (currentVersion === 0) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
      CREATE TABLE activities (
        id INTEGER PRIMARY KEY NOT NULL,
        title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
        completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
      PRAGMA user_version = 1;
      `);
    });
    currentVersion = 1;
  }
  if (currentVersion >= targetVersion) return;
  if (currentVersion === 1) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE categories (
          id INTEGER PRIMARY KEY NOT NULL,
          name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
          name_key TEXT NOT NULL UNIQUE,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE habits (
          id INTEGER PRIMARY KEY NOT NULL,
          category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
          title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
          title_key TEXT NOT NULL,
          archived_at TEXT,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          UNIQUE (category_id, title_key)
        );
        CREATE TABLE habit_entries (
          id INTEGER PRIMARY KEY NOT NULL,
          habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE RESTRICT,
          local_date TEXT NOT NULL CHECK (
            length(local_date) = 10 AND
            local_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND
            substr(local_date, 1, 4) <> '0000' AND date(local_date, '+0 days') IS local_date
          ),
          completed INTEGER NOT NULL CHECK (completed IN (0, 1)),
          habit_title TEXT NOT NULL,
          category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
          category_name TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          UNIQUE (habit_id, local_date)
        );
        CREATE INDEX habits_category ON habits(category_id);
        CREATE INDEX entries_date ON habit_entries(local_date);
        CREATE INDEX entries_category ON habit_entries(category_id);
        PRAGMA user_version = 2;
      `);
    });
    currentVersion = 2;
  }
  if (currentVersion >= targetVersion) return;
  if (currentVersion === 2) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE habit_schedules (
          id INTEGER PRIMARY KEY NOT NULL,
          habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE RESTRICT,
          valid_from TEXT NOT NULL CHECK (
            length(valid_from) = 10 AND valid_from GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
            AND substr(valid_from, 1, 4) <> '0000' AND date(valid_from, '+0 days') IS valid_from
          ),
          valid_until TEXT CHECK (valid_until IS NULL OR (
            length(valid_until) = 10 AND valid_until GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
            AND substr(valid_until, 1, 4) <> '0000' AND date(valid_until, '+0 days') IS valid_until
            AND valid_until > valid_from
          )),
          weekdays INTEGER NOT NULL CHECK (typeof(weekdays) = 'integer' AND weekdays BETWEEN 1 AND 127),
          UNIQUE(habit_id, valid_from)
        );
        CREATE TRIGGER schedules_no_overlap_insert BEFORE INSERT ON habit_schedules
        WHEN EXISTS (SELECT 1 FROM habit_schedules s WHERE s.habit_id = NEW.habit_id
          AND (NEW.valid_until IS NULL OR s.valid_from < NEW.valid_until)
          AND (s.valid_until IS NULL OR NEW.valid_from < s.valid_until))
        BEGIN SELECT RAISE(ABORT, 'Overlapping habit schedules'); END;
        CREATE TRIGGER schedules_no_overlap_update BEFORE UPDATE ON habit_schedules
        WHEN EXISTS (SELECT 1 FROM habit_schedules s WHERE s.habit_id = NEW.habit_id AND s.id <> NEW.id
          AND (NEW.valid_until IS NULL OR s.valid_from < NEW.valid_until)
          AND (s.valid_until IS NULL OR NEW.valid_from < s.valid_until))
        BEGIN SELECT RAISE(ABORT, 'Overlapping habit schedules'); END;
        -- Legacy habits were always daily. This baseline preserves any historical local date
        -- without guessing a local creation date from a UTC timestamp.
        INSERT INTO habit_schedules(habit_id, valid_from, weekdays)
          SELECT id, '0001-01-01', 127 FROM habits;
        PRAGMA user_version = 3;
      `);
    });
    currentVersion = 3;
  }
  if (currentVersion >= targetVersion) return;
  if (currentVersion === 3) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        ALTER TABLE habits ADD COLUMN created_local_date TEXT CHECK (created_local_date IS NULL OR (
          length(created_local_date) = 10 AND created_local_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
          AND substr(created_local_date, 1, 4) <> '0000' AND date(created_local_date, '+0 days') IS created_local_date
        ));
        ALTER TABLE habits ADD COLUMN archived_local_date TEXT CHECK (archived_local_date IS NULL OR (
          archived_at IS NOT NULL AND length(archived_local_date) = 10
          AND archived_local_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
          AND substr(archived_local_date, 1, 4) <> '0000' AND date(archived_local_date, '+0 days') IS archived_local_date
          AND (created_local_date IS NULL OR archived_local_date >= created_local_date)
        ));
        -- Only the first real schedule of a v0.2.2 habit proves its local creation date.
        -- The legacy baseline and UTC archive timestamps cannot reconstruct local dates.
        UPDATE habits SET created_local_date = (
          SELECT MIN(valid_from) FROM habit_schedules s WHERE s.habit_id = habits.id
        ) WHERE (SELECT MIN(valid_from) FROM habit_schedules s WHERE s.habit_id = habits.id) > '0001-01-01';
        PRAGMA user_version = 4;
      `);
    });
    currentVersion = 4;
  }
  if (currentVersion >= targetVersion) return;
  if (currentVersion === 4) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        ALTER TABLE habits ADD COLUMN kind TEXT NOT NULL DEFAULT 'boolean'
          CHECK (kind IN ('boolean', 'quantity', 'duration'));
        ALTER TABLE habits ADD COLUMN unit TEXT CHECK (
          (kind = 'boolean' AND unit IS NULL) OR
          (kind = 'quantity' AND unit IS NOT NULL AND unit IN ('count', 'ml', 'km', 'pages', 'steps')) OR
          (kind = 'duration' AND unit IS NOT NULL AND unit = 's')
        );
        ALTER TABLE habit_entries ADD COLUMN kind TEXT NOT NULL DEFAULT 'boolean'
          CHECK (kind IN ('boolean', 'quantity', 'duration'));
        ALTER TABLE habit_entries ADD COLUMN unit TEXT CHECK (
          (kind = 'boolean' AND unit IS NULL) OR
          (kind = 'quantity' AND unit IS NOT NULL AND unit IN ('count', 'ml', 'km', 'pages', 'steps')) OR
          (kind = 'duration' AND unit IS NOT NULL AND unit = 's')
        );
        -- Quantity: integer thousandths of unit. Duration: integer seconds.
        -- NULL is an explicit unknown value; zero is an actual measurement.
        ALTER TABLE habit_entries ADD COLUMN value INTEGER CHECK (
          (kind = 'boolean' AND value IS NULL) OR
          (kind IN ('quantity', 'duration') AND (value IS NULL OR
            (typeof(value) = 'integer' AND value BETWEEN 0 AND 999999999999)))
        );
        CREATE TRIGGER habits_measurement_locked BEFORE UPDATE OF kind, unit ON habits
        WHEN (NEW.kind <> OLD.kind OR NEW.unit IS NOT OLD.unit)
          AND EXISTS (SELECT 1 FROM habit_entries WHERE habit_id = OLD.id)
        BEGIN SELECT RAISE(ABORT, 'Historical measurement is locked'); END;
        CREATE TRIGGER entries_measurement_insert BEFORE INSERT ON habit_entries
        WHEN EXISTS (SELECT 1 FROM habits WHERE id = NEW.habit_id)
          AND NOT EXISTS (SELECT 1 FROM habits WHERE id = NEW.habit_id
          AND kind = NEW.kind AND unit IS NEW.unit)
        BEGIN SELECT RAISE(ABORT, 'Incompatible habit measurement'); END;
        CREATE TRIGGER entries_measurement_update BEFORE UPDATE OF kind, unit, habit_id ON habit_entries
        WHEN NEW.kind <> OLD.kind OR NEW.unit IS NOT OLD.unit OR NEW.habit_id <> OLD.habit_id
        BEGIN SELECT RAISE(ABORT, 'Historical measurement is immutable'); END;
        PRAGMA user_version = 5;
      `);
    });
    currentVersion = 5;
  }
  if (currentVersion >= targetVersion) return;
  if (currentVersion === 5) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE habit_inactive_periods (
          id INTEGER PRIMARY KEY NOT NULL,
          habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE RESTRICT,
          valid_from TEXT NOT NULL CHECK(length(valid_from) = 10 AND valid_from GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
            AND substr(valid_from,1,4) <> '0000' AND date(valid_from,'+0 days') IS valid_from),
          valid_until TEXT NOT NULL CHECK(length(valid_until) = 10 AND valid_until GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
            AND date(valid_until,'+0 days') IS valid_until AND valid_until > valid_from),
          UNIQUE(habit_id, valid_from)
        );
        CREATE TRIGGER inactive_no_overlap_insert BEFORE INSERT ON habit_inactive_periods
        WHEN EXISTS(SELECT 1 FROM habit_inactive_periods p WHERE p.habit_id=NEW.habit_id
          AND p.valid_from < NEW.valid_until AND NEW.valid_from < p.valid_until)
        BEGIN SELECT RAISE(ABORT, 'Overlapping inactive periods'); END;
        CREATE TRIGGER inactive_no_overlap_update BEFORE UPDATE ON habit_inactive_periods
        WHEN EXISTS(SELECT 1 FROM habit_inactive_periods p WHERE p.habit_id=NEW.habit_id AND p.id<>NEW.id
          AND p.valid_from < NEW.valid_until AND NEW.valid_from < p.valid_until)
        BEGIN SELECT RAISE(ABORT, 'Overlapping inactive periods'); END;
        PRAGMA user_version = 6;
      `);
      // Restored active generations carry a manifest. Advance its schema in the
      // same transaction: otherwise the second cold start rejects our own upgrade.
      if (await db.getFirstAsync("SELECT name FROM sqlite_master WHERE type='table' AND name='app_backup'")) {
        await db.execAsync('UPDATE app_backup SET schema_version = 6 WHERE id = 1;');
      }
    });
    currentVersion = 6;
  }
  if (currentVersion >= targetVersion) return;
  if (currentVersion === 6) {
    // SQLite's generalized table-rebuild procedure: disable FK enforcement outside
    // the transaction, preserve all dependent DDL/IDs, validate before committing,
    // and restore enforcement even after rollback. No writable_schema or data conversion.
    await db.execAsync('PRAGMA foreign_keys = OFF;');
    try {
      await db.withTransactionAsync(async () => {
        const dependent = await db.getAllAsync<{ sql: string }>(`SELECT sql FROM sqlite_master
          WHERE tbl_name IN ('habits', 'habit_entries') AND type IN ('index', 'trigger') AND sql IS NOT NULL
          ORDER BY type, name`);
        for (const table of ['habits', 'habit_entries']) {
          const original = await db.getFirstAsync<{ sql: string }>('SELECT sql FROM sqlite_master WHERE type = ? AND name = ?', 'table', table);
          const oldCheck = "unit IN ('count', 'ml', 'km', 'pages', 'steps')";
          if (!original?.sql.includes(oldCheck)) throw new Error('Esquema de unidades inesperado; no se modifica la base.');
          const definition = original.sql.replace(/^CREATE TABLE (?:"?)(habits|habit_entries)(?:"?)/, `CREATE TABLE ${table}_v7`)
            .replace(oldCheck, `typeof(unit) = 'text' AND unit <> 's' AND length(unit) BETWEEN 1 AND 32
              AND unit = trim(unit) AND instr(unit, '  ') = 0 AND instr(unit, char(0)) = 0
              AND unit NOT GLOB ('*[' || char(1) || '-' || char(31) || char(127) || ']*')
              AND unit NOT GLOB '*[";<>@=+\\]*' AND instr(unit, char(39)) = 0`);
          await db.execAsync(definition);
          await db.execAsync(`INSERT INTO ${table}_v7 SELECT * FROM ${table};`);
        }
        await db.execAsync(`DROP TABLE habit_entries; DROP TABLE habits;
          ALTER TABLE habits_v7 RENAME TO habits; ALTER TABLE habit_entries_v7 RENAME TO habit_entries;`);
        for (const object of dependent) await db.execAsync(object.sql);
        if (await db.getFirstAsync('PRAGMA foreign_key_check')) throw new Error('Referencias inválidas; migración cancelada.');
        const integrity = await db.getFirstAsync<{ integrity_check: string }>('PRAGMA integrity_check');
        if (integrity?.integrity_check !== 'ok') throw new Error('Integridad inválida; migración cancelada.');
        await db.execAsync('PRAGMA user_version = 7;');
        if (await db.getFirstAsync("SELECT name FROM sqlite_master WHERE type='table' AND name='app_backup'")) {
          await db.execAsync('UPDATE app_backup SET schema_version = 7 WHERE id = 1;');
        }
      });
    } finally {
      await db.execAsync('PRAGMA foreign_keys = ON;');
    }
    if ((await db.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys'))?.foreign_keys !== 1) {
      throw new Error('No se pudo activar la integridad referencial.');
    }
  }
}
