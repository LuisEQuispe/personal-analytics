/** SQLite exposes a native path on Android; FileSystem requires an absolute file URI. */
export function sqliteFileUri(directory: string): string {
  if (directory.startsWith('file:///')) return directory;
  if (!directory.startsWith('/')) throw new Error('El directorio SQLite no es una ruta local absoluta.');
  return 'file://' + directory.split('/').map(segment => encodeURIComponent(segment)).join('/');
}
