import { useEffect, useRef, useState } from 'react';
import { createBackup, restoreBackup, getPreventiveBackup, saveBackupExternally } from '@/data/backups';
import { saveFailureMessage } from '@/data/file-save';
import { pickBackup, shareBackup, getRecoveryNotice, consumePrepared, type PreparedBackup } from '@/data/backup-native';
import { BusinessError } from '@/data/errors';

export function useBackups() {
  const locked = useRef(false); const mounted = useRef(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(getRecoveryNotice);
  const [selected, setSelected] = useState<PreparedBackup | null>(null);
  useEffect(() => () => { if (selected) consumePrepared(selected.name); }, [selected]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function run(task: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError(null); setNotice(null);
    try { await task(); }
    catch (cause) {
      if (!(cause instanceof BusinessError)) console.error('[SQLite:backup-restore]', cause);
      if (mounted.current) setError(cause instanceof BusinessError ? cause.message
        : saveFailureMessage(cause));
    } finally { locked.current = false; if (mounted.current) setBusy(false); }
  }
  return { busy, error, notice, selected,
    save: () => run(async () => {
      const result = await saveBackupExternally();
      if (mounted.current) setNotice(result.status === 'saved'
        ? `Respaldo guardado y verificado en la carpeta elegida: ${result.name}. Disponible en Mis archivos.`
        : 'Guardado cancelado. No se creó un respaldo externo ni una nueva copia interna.');
    }),
    backup: () => run(async () => {
      const name = await createBackup(); await shareBackup(name);
      if (mounted.current) setNotice('Respaldo verificado y preparado; selector de compartir cerrado. Comprueba el destino: no se puede confirmar el envío.');
    }),
    preventive: () => run(async () => {
      await shareBackup(await getPreventiveBackup());
      if (mounted.current) setNotice('Copia preventiva verificada y preparada. Comprueba el destino elegido.');
    }),
    pick: () => run(async () => {
      setSelected(null);
      const file = await pickBackup();
      if (mounted.current) { setSelected(file); if (!file) setNotice('Selección cancelada. La base actual no cambió.'); }
      else if (file) consumePrepared(file.name);
    }),
    cancel: () => { if (!locked.current) setSelected(null); },
    restore: () => run(async () => {
      if (!selected) throw new BusinessError('Selecciona primero un respaldo válido.');
      await restoreBackup(selected.name);
      if (mounted.current) { setSelected(null); setNotice('Restauración completada. Se conservó una copia preventiva verificada y se actualizaron las pantallas.'); }
    }),
  };
}
