import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// Shared by Node tests and the fixture CLI. Uses the installed TypeScript compiler;
// no native Expo import, downloaded runner, or separate SQL implementation.
const modules = new Map();
function dataModuleURL(name) {
  if (modules.has(name)) return modules.get(name);
  const source = readFileSync(new URL(`../../src/data/${name}.ts`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const resolved = outputText.replace(/from ['"]\.\/([^'"]+)['"]/g,
    (_, dependency) => `from '${dataModuleURL(dependency)}'`);
  const url = `data:text/javascript;base64,${Buffer.from(resolved).toString('base64')}`;
  modules.set(name, url);
  return url;
}
export const loadDataModule = (name) => import(dataModuleURL(name));

export function adapt(sqlite) {
  return {
    execAsync: async (sql) => { sqlite.exec(sql); },
    getFirstAsync: async (sql, ...params) => sqlite.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql, ...params) => sqlite.prepare(sql).all(...params),
    runAsync: async (sql, ...params) => {
      const result = sqlite.prepare(sql).run(...params);
      return { changes: result.changes, lastInsertRowId: result.lastInsertRowid };
    },
    async withTransactionAsync(task) {
      sqlite.exec('BEGIN');
      try { await task(); sqlite.exec('COMMIT'); }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
}
