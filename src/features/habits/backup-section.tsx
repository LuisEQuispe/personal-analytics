import { Platform, Text, View } from 'react-native';
import { useEffect } from 'react';
import { useBackups } from '@/hooks/use-backups';
import { Action, Feedback, Icon, useDesign } from './ui';

export function BackupSection({ onBusyChange }: { onBusyChange?: (busy: boolean) => void }) {
  const { styles } = useDesign();
  // Native-only hook is mounted below; supplementary web never opens the native filesystem.
  return Platform.OS === 'web' ? <Text style={styles.muted}>Respaldo y restauración disponibles en Android. La vista web complementaria no comparte sus datos con el teléfono.</Text>
    : <NativeBackupSection onBusyChange={onBusyChange} />;
}
function NativeBackupSection({ onBusyChange }: { onBusyChange?: (busy: boolean) => void }) {
  const { styles } = useDesign();
  const model = useBackups();
  useEffect(() => { onBusyChange?.(model.busy); }, [model.busy, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);
  return <View style={styles.fieldGroup}>
    <Text style={styles.muted}>El respaldo contiene datos privados sin cifrado propio. Guárdalo en un lugar de confianza.</Text>
    <Action selected icon="download" disabled={model.busy} onPress={() => { void model.save(); }}>Guardar respaldo</Action>
    <Action icon="share-2" disabled={model.busy} onPress={() => { void model.backup(); }}>Compartir respaldo</Action>
    <View style={styles.rule} /><Icon name="alert-triangle" /><Text style={styles.title}>Restaurar una copia</Text><Text style={styles.muted}>Esta operación reemplaza tus datos. Primero se verifica el archivo y se solicita confirmación.</Text><Action icon="upload" disabled={model.busy} onPress={() => { void model.pick(); }}>Restaurar respaldo</Action>
    <Action disabled={model.busy} onPress={() => { void model.preventive(); }}>Compartir copia preventiva</Action>
    {model.selected && <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>Confirmar reemplazo de datos</Text>
      <Text style={styles.text}>Copia verificada del {new Date(model.selected.createdAt).toLocaleString('es')}: {model.selected.entries} registros.</Text>
      <Text style={styles.text}>Restaurar reemplazará TODOS los datos actuales de esta base. Antes se guardará una copia preventiva verificada. No se combinarán datos. No cierres la aplicación durante la operación.</Text>
      <Action danger icon="alert-triangle" disabled={model.busy} onPress={() => { void model.restore(); }}>Confirmar: reemplazar los datos actuales</Action>
      <Action disabled={model.busy} onPress={model.cancel}>Cancelar restauración</Action>
    </View>}
    <Feedback busy={model.busy} error={model.error} notice={model.notice} />
  </View>;
}
