import { BusinessError } from '../data/errors';
import { saveFile } from './save-file';
import type { SaveResult } from '../data/file-save';

export async function deliverCsv(csv: string, filename: string, action: 'save' | 'share' = 'save'): Promise<SaveResult | { status: 'share-closed' }> {
  const { File, Paths } = await import('expo-file-system');
  const file = new File(Paths.cache, filename);
  file.create();
  await file.write(csv);
  if (action === 'save') return saveFile(file, 'text/csv');
  const Sharing = await import('expo-sharing');
  if (!await Sharing.isAvailableAsync()) throw new BusinessError('Este dispositivo no permite compartir archivos.');
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: 'Compartir CSV', UTI: 'public.comma-separated-values-text' });
  return { status: 'share-closed' };
  // Leave the cache file available: the receiving app may read it after the share sheet closes.
}
