import { useEffect, useRef, useState } from 'react';
import { getDatabase } from '@/data/database';
import { readExportRows, type ExportFilter } from '@/data/record-export';
import { recordsCsv } from '@/data/csv';
import { BusinessError } from '@/data/errors';
import { deliverCsv } from '@/services/export-file';
import { saveFailureMessage } from '@/data/file-save';

let sequence = 0;
export function useCsvExport() {
  const lock = useRef(false); const mounted = useRef(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function run(filter: ExportFilter, action: 'save' | 'share' = 'save') {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(null); setNotice(null);
    try {
      const rows = await readExportRows(await getDatabase(), filter);
      const source = process.env.EXPO_PUBLIC_DEMO === '1' ? 'demo' : 'normal';
      const filename = `personal-analytics-${source}-records-${new Date().toISOString().replaceAll(':', '-')}-${sequence++}.csv`;
      const result = await deliverCsv(recordsCsv(rows, source), filename, action);
      if (mounted.current) setNotice(result.status === 'saved'
        ? `CSV guardado y verificado en la carpeta elegida: ${result.name}. ${rows.length} registros. Disponible en Mis archivos.`
        : result.status === 'cancelled' ? 'Guardado cancelado. No se creó una copia externa.'
          : result.status === 'share-closed' ? 'CSV preparado; selector de compartir cerrado. Comprueba el destino: no se puede confirmar el envío.'
            : `Descarga solicitada: ${rows.length} registros. Comprueba el archivo en tu navegador.`);
    } catch (cause) {
      if (!(cause instanceof BusinessError)) console.error('[CSV:export]', cause);
      if (mounted.current) setError(cause instanceof BusinessError ? cause.message : saveFailureMessage(cause));
    } finally { lock.current = false; if (mounted.current) setBusy(false); }
  }
  return { busy, error, notice, run };
}
