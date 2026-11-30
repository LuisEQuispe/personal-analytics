import type { Directory, File } from 'expo-file-system';
import { copyFileChunks, pickerCancelled, saveVerifiedFile } from '../data/file-save';

export async function pickSaveDirectory(): Promise<Directory | null> {
  try { const { Directory } = await import('expo-file-system'); return await Directory.pickDirectoryAsync(); }
  catch (cause) { if (pickerCancelled(cause)) return null; throw cause; }
}
export const saveFile = (file: File, mime: string, directory?: Directory) => saveVerifiedFile(
  file, mime, () => directory ? Promise.resolve(directory) : pickSaveDirectory(),
  async target => {
    // SDK copy(overwrite:true) can delete a freshly created SAF document and invalidate its URI.
    // Write its bytes through the granted descriptor instead, never deleting/replacing documents.
    const { FileMode } = await import('expo-file-system');
    await copyFileChunks(() => file.open(FileMode.ReadOnly), () => target.open(FileMode.WriteOnly));
  },
);
