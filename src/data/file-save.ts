export type SaveResult = { status: 'cancelled' } | { status: 'saved'; uri: string; name: string; size: number; sha256: string };
type Probe = { readonly uri: string; readonly name: string; readonly exists: boolean; readonly size: number | null; digest(algorithm: 'SHA-256'): Promise<string> };
type Folder<T> = { list(): { name: string }[]; createFile(name: string, mime: string): T };

/** Creates a new document only. SHA-256 readback verifies bytes, not just a successful API call. */
export async function saveVerifiedFile<T extends Probe>(source: T, mime: string, pick: () => Promise<Folder<T> | null>, copy: (target: T) => Promise<void>): Promise<SaveResult> {
  const folder = await pick();
  if (!folder) return { status: 'cancelled' };
  if (!source.exists || source.size === null) throw new Error('El archivo preparado no está disponible.');
  const size = source.size;
  const sha256 = await source.digest('SHA-256');
  const names = new Set(folder.list().map(file => file.name));
  let name = source.name;
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : '';
  for (let n = 1; names.has(name); n++) name = `${stem} (${n})${extension}`;
  const destination = folder.createFile(name, mime);
  // The adapter writes only this newly created document, never a pre-existing file.
  await copy(destination);
  if (!destination.exists || destination.size !== size || await destination.digest('SHA-256') !== sha256) {
    throw new Error('No se pudo verificar la copia externa. No utilices ese archivo; el original se conserva.');
  }
  return { status: 'saved', uri: destination.uri, name: destination.name, size, sha256 };
}

export function pickerCancelled(cause: unknown): boolean {
  const error = cause as { code?: string; message?: string } | null;
  // R8 derives an obfuscated native code (observed ERR_WG0); only accept the exact SDK cancellation.
  return error?.code === 'ERR_PICKER_CANCELLED'
    || error?.message === 'The file picker was cancelled by the user'
    || error?.message === "Call to function 'FileSystem.pickDirectoryAsync' has been rejected.\n→ Caused by: The file picker was cancelled by the user";
}
export function saveFailureMessage(cause: unknown): string {
  const visited = new Set<unknown>();
  while (cause && !visited.has(cause)) {
    visited.add(cause);
    const error = cause as { message?: string; code?: string; cause?: unknown };
    if (/ENOSPC|no space left|not enough space/i.test(`${error.code ?? ''} ${error.message ?? ''}`)) {
      return 'No hay espacio suficiente. El original se conserva; una copia parcial no debe utilizarse.';
    }
    cause = error.cause;
  }
  return 'No se pudo guardar o verificar el archivo. Comprueba el espacio y el acceso a la carpeta. El original se conserva; no utilices una copia parcial.';
}

type Reader = { readBytes(size: number): Promise<Uint8Array>; close(): void };
type Writer = { writeBytes(bytes: Uint8Array): Promise<void>; close(): void };
/** Bounded memory, sequential writes, and closed descriptors even after open/write/close failures. */
export async function copyFileChunks(openReader: () => Reader, openWriter: () => Writer): Promise<void> {
  const reader = openReader();
  let writer: Writer | undefined;
  const failures: unknown[] = [];
  try {
    writer = openWriter();
    for (;;) {
      const chunk = await reader.readBytes(64 * 1024);
      if (!chunk.length) break;
      await writer.writeBytes(chunk);
    }
  } catch (cause) { failures.push(cause); }
  finally {
    for (const handle of [writer, reader]) {
      try { handle?.close(); } catch (cause) { failures.push(cause); }
    }
  }
  if (failures.length === 1) throw failures[0];
  if (failures.length) throw new AggregateError(failures, 'Fallo al copiar/cerrar el archivo.');
}
