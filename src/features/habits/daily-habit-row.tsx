import { useRef, useState } from 'react';
import { Keyboard, Text, TextInput, View } from 'react-native';
import type { Habit } from '@/data/habits';
import { BusinessError } from '@/data/errors';
import { formatValue, parseDuration, parseQuantity, quantityInput, QUANTITY_UNITS } from '@/data/measurements';
import { Action, Feedback, Icon, Sheet, type FocusTarget, useDesign } from './ui';

export function DailyHabitRow({ habit, busy, record, removeRecord, writeError, writeDetails, retry }: {
  removeRecord: (id: number) => Promise<boolean>;
  habit: Habit; busy: boolean; writeError: string | null; writeDetails: string | null; retry: () => Promise<boolean>; record: (id: number, completed: boolean, value?: number | null) => Promise<boolean>;
}) {
  const { styles, theme } = useDesign();
  const opener = useRef<FocusTarget>(null);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(() => quantityInput(habit.value));
  const [minutes, setMinutes] = useState(() => habit.value === null ? '' : String(Math.floor(habit.value / 60)));
  const [seconds, setSeconds] = useState(() => habit.value === null ? '' : String(habit.value % 60));
  const [error, setError] = useState<string | null>(null);
  const dirty = amount !== quantityInput(habit.value) || minutes !== (habit.value === null ? '' : String(Math.floor(habit.value / 60))) || seconds !== (habit.value === null ? '' : String(habit.value % 60));
  function edit() { setAmount(quantityInput(habit.value)); setMinutes(habit.value === null ? '' : String(Math.floor(habit.value / 60))); setSeconds(habit.value === null ? '' : String(habit.value % 60)); setError(null); setOpen(true); }
  const measured = habit.kind !== 'boolean';
  const state = habit.completed === null ? 'Sin registro' : habit.completed === 1 ? 'Realizado' : 'Pendiente';
  const color = habit.completed === 1 ? theme.colors.primary : habit.completed === 0 ? theme.colors.warning : theme.colors.muted;
  async function save(completed: boolean) {
    setError(null);
    try {
      const value = habit.kind === 'quantity' ? parseQuantity(amount) : habit.kind === 'duration' ? parseDuration(minutes, seconds) : null;
      if (await record(habit.id, completed, value)) { Keyboard.dismiss(); setOpen(false); }
    } catch (cause) {
      if (!(cause instanceof BusinessError)) console.error('[measurement:input]', cause);
      setError(cause instanceof BusinessError ? cause.message : 'No se pudo preparar el registro. Vuelve a intentarlo.');
    }
  }
  return <View style={styles.listRow}>
    <View style={styles.row}>
      {measured && <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: theme.colors.tint, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={habit.kind === 'quantity' ? 'hash' : 'clock'} size={18} />
      </View>}
      <View style={styles.rowLabel}><Text style={styles.title}>{habit.title}</Text>
        <Text accessibilityLiveRegion="polite" style={[styles.muted, { color }]}>{state}{measured && habit.completed !== null ? ` · ${formatValue(habit.kind, habit.unit, habit.value)}` : ''}</Text>
      </View>
      {measured ? <Action buttonRef={opener} quiet icon="edit-3" label={`Registrar ${habit.title}`} disabled={busy} onPress={edit} /> :
        <View style={styles.toolbar}>
          <Action quiet icon="clock" disabled={busy} selected={habit.completed === 0} label={`Marcar ${habit.title} como pendiente`} onPress={() => { void save(false); }} />
          <Action quiet icon="check" disabled={busy} selected={habit.completed === 1} label={`Marcar ${habit.title} como realizado`} onPress={() => { void save(true); }} />
        </View>}
    </View>
    {habit.completed !== null && <Action icon="rotate-ccw" disabled={busy} label={`Retirar registro de ${habit.title}`} onPress={() => { void removeRecord(habit.id); }}>Sin registro</Action>}
    {!measured && error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <Sheet visible={open} title={habit.title} disabled={busy} dirty={dirty} returnFocus={opener} onClose={() => setOpen(false)} footer={<View style={styles.toolbar}><Action icon="check" selected disabled={busy} label="Guardar realizado" onPress={() => { void save(true); }}>Realizado</Action><Action icon="clock" disabled={busy} label="Guardar pendiente" onPress={() => { void save(false); }}>Pendiente</Action></View>}>
      {habit.kind === 'quantity' && <View style={styles.fieldGroup}>
        <Text style={styles.title}>Cantidad · {QUANTITY_UNITS[habit.unit as keyof typeof QUANTITY_UNITS]}</Text>
        <TextInput accessibilityLabel={`Cantidad de ${habit.title}`} value={amount} onChangeText={value => { setAmount(value); setError(null); }}
          keyboardType="decimal-pad" editable={!busy} maxLength={13} placeholder="Sin valor" placeholderTextColor={theme.colors.muted} style={styles.input} />
      </View>}
      {habit.kind === 'duration' && <View style={[styles.fieldGroup, styles.row]}>
        <View style={styles.rowLabel}><Text style={styles.text}>Minutos</Text>
          <TextInput accessibilityLabel={`Minutos de ${habit.title}`} value={minutes} onChangeText={value => { setMinutes(value); setError(null); }}
            keyboardType="number-pad" editable={!busy} maxLength={11} placeholder="Sin valor" placeholderTextColor={theme.colors.muted} style={styles.input} /></View>
        <View style={styles.rowLabel}><Text style={styles.text}>Segundos (0–59)</Text>
          <TextInput accessibilityLabel={`Segundos de ${habit.title}`} value={seconds} onChangeText={value => { setSeconds(value); setError(null); }}
            keyboardType="number-pad" editable={!busy} maxLength={2} placeholder="Sin valor" placeholderTextColor={theme.colors.muted} style={styles.input} /></View>
      </View>}
      <Text style={styles.muted}>Vacío: sin valor. 0: cero. Elige el estado al guardar.</Text>
      <Feedback busy={false} error={error ?? writeError} details={error ? null : writeDetails} notice={null} />
      {writeError && <Action icon="refresh-cw" disabled={busy} onPress={() => { void retry(); }}>Reintentar conexión</Action>}

    </Sheet>
  </View>;
}
