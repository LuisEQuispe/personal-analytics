import { useCallback, useRef, useState } from 'react';
import { BackHandler, FlatList, Keyboard, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useDailyHabits } from '@/hooks/use-daily-habits';
import { DAILY, frequencyLabel, WEEKDAYS } from '@/data/schedules';
import { formatDate } from '@/data/presentation';
import { nextLocalDate } from '@/data/dates';
import { Screen, Action, EmptyState, Feedback, Icon, type IconName, type FocusTarget, PageTitle, Select, Sheet, useDesign } from './ui';
import { KIND_LABELS, type HabitKind, type Measurement } from '@/data/measurements';
import { UnitSelect } from './unit-select';

type Section = 'habits' | 'categories';
const menu: { id: Section; title: string; detail: string; icon: IconName }[] = [
  { id: 'habits', title: 'Hábitos', detail: 'Crea, edita y organiza tu rutina', icon: 'check-square' },
  { id: 'categories', title: 'Categorías', detail: 'Da un lugar a cada hábito', icon: 'grid' },
];
export default function ManageScreen() {
  const { styles, theme } = useDesign();
  const model = useDailyHabits();
  const { create } = useLocalSearchParams<{ create?: string }>();
  const newButton = useRef<FocusTarget>(null);
  const lastOpener = useRef<FocusTarget>(null);
  const [initialForm, setInitialForm] = useState(JSON.stringify(['', null, DAILY, false, 'boolean', 'count']));
  const [tab, setTab] = useState<Section | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<number>();
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [archiveId, setArchiveId] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [options, setOptions] = useState<{ id: number; title: string; categoryId: number; archived: boolean } | null>(null);
  const [deleting, setDeleting] = useState<{ id: number; title: string; count: number } | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [frequency, setFrequency] = useState(DAILY);
  const [weekly, setWeekly] = useState(false);
  const [kind, setKind] = useState<HabitKind>('boolean');
  const [unit, setUnit] = useState<Measurement['unit']>('count');
  const measurementLocked = !!model.habits.find(item => item.id === editing)?.measurementLocked;
  const category = model.categories.find(item => item.id === categoryId) ?? model.categories[0];
  const categoryTab = tab === 'categories';
  function reset() { setName(''); setEditing(undefined); setCategoryId(null); setArchiveId(null); setFrequency(DAILY); setWeekly(false); setKind('boolean'); setUnit('count'); setInitialForm(JSON.stringify(['', null, DAILY, false, 'boolean', 'count'])); }
  useFocusEffect(useCallback(() => {
    if ((create === 'habit' || create === 'category') && model.ready && !model.busy) {
      setTab(create === 'habit' ? 'habits' : 'categories'); reset(); setFormOpen(true);
      router.setParams({ create: undefined });
    }
  }, [create, model.ready, model.busy]));
  function editItem(item: { id: number; title: string; categoryId: number }) {
    setEditing(item.id); setName(item.title); setCategoryId(item.categoryId); setArchiveId(null);
    const habit = categoryTab ? undefined : model.habits.find(value => value.id === item.id);
    const mask = habit?.nextWeekdays ?? habit?.weekdays ?? DAILY;
    setFrequency(mask); setWeekly(mask !== DAILY); setKind(habit?.kind ?? 'boolean'); setUnit(habit?.unit ?? 'count');
    setInitialForm(JSON.stringify([item.title, item.categoryId, mask, mask !== DAILY, habit?.kind ?? 'boolean', habit?.unit ?? 'count']));
    setOptions(null); setFormOpen(true);
  }
  // A restoration changes the dataset; a draft must not target IDs from the previous one.
  const [draftRevision, setDraftRevision] = useState(model.revision);
  if (draftRevision !== model.revision) { setDraftRevision(model.revision); setFormOpen(false); setArchiveId(null); setOptions(null); setDeleting(null); }
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'android' || !tab) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (formOpen || archiveId !== null || options || deleting) return false; // Modal handles Back.
      if (!model.busy) setTab(null);
      return true;
    });
    return () => subscription.remove();
  }, [tab, formOpen, archiveId, options, deleting, model.busy]));
  async function prepareDelete() {
    if (!options || preparing) return;
    setPreparing(true); setActionError(null);
    try {
      const count = categoryTab ? 0 : await model.entryCount(options.id);
      setDeleting({ id: options.id, title: options.title, count }); setOptions(null);
    } catch (cause) {
      console.error('[management:delete-preview]', cause);
      setActionError('No se pudo comprobar el historial. Reintenta antes de eliminar.');
    } finally { setPreparing(false); }
  }
  async function save() {
    const ok = categoryTab ? await model.saveCategory(name, editing)
      : category ? await model.saveHabit(name, category.id, editing, frequency,
        { kind, unit: kind === 'boolean' ? null : kind === 'duration' ? 's' : unit }) : false;
    if (ok) { Keyboard.dismiss(); setFormOpen(false); reset(); }
  }
  const items = tab === 'categories'
    ? model.categories.map(item => ({ id: item.id, title: item.name, categoryId: 0, subtitle: 'Categoría', archived: false }))
    : tab === 'habits' ? model.habits.map(item => ({ id: item.id, title: item.title, categoryId: item.categoryId,
      subtitle: `${item.categoryName} · ${KIND_LABELS[item.kind]} · ${item.archivedAt ? 'Archivado' : frequencyLabel(item.weekdays)}${
        item.nextFrom ? `\nDesde ${formatDate(item.nextFrom)}: ${frequencyLabel(item.nextWeekdays!)}` : ''}`, archived: !!item.archivedAt })) : [];
  const visibleItems = items.filter(item => item.title.toLocaleLowerCase('es').includes(query.trim().toLocaleLowerCase('es'))
    && (categoryTab || status === 'all' || (status === 'archived' ? item.archived : !item.archived)));
  return <Screen style={styles.safe} edges={['left', 'right']}>
    <FlatList data={visibleItems} keyExtractor={item => String(item.id)} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
      ListHeaderComponent={<View style={{ gap: 12 }}>
        <PageTitle title={tab ? menu.find(item => item.id === tab)!.title : 'Gestión'} />
        {tab && <View style={styles.toolbar}><Action icon="arrow-left" disabled={model.busy} onPress={() => { setTab(null); reset(); }}>Gestión</Action>
          {(tab === 'habits' || tab === 'categories') && <Action buttonRef={newButton} icon="plus" selected disabled={!model.ready || model.busy} onPress={() => { lastOpener.current = newButton.current; reset(); setFormOpen(true); }}>
            {categoryTab ? 'Nueva categoría' : 'Nuevo hábito'}</Action>}</View>}
        {!tab && <>
          {menu.map(item => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.title} onPress={() => { setTab(item.id); setQuery(''); setStatus('all'); reset(); }}
            style={({ pressed }) => [styles.listRow, styles.row, { minHeight: 64 }, pressed && { backgroundColor: theme.colors.tint }]}>
            <View style={{ padding: 12, backgroundColor: theme.colors.tint, borderRadius: 14 }}><Icon name={item.icon} /></View>
            <View style={styles.rowLabel}><Text style={styles.title}>{item.title}</Text><Text style={styles.muted}>{item.detail}</Text></View><Icon name="chevron-right" size={18} />
          </Pressable>)}
          <Action icon="settings" onPress={() => router.push('/settings')}>Ajustes</Action>
        </>}

        <Feedback busy={model.busy} error={model.error} details={model.diagnostic} notice={model.notice} />
        {tab && (items.length >= 8 || query) && <TextInput accessibilityLabel="Buscar por nombre" placeholder="Buscar" placeholderTextColor={theme.colors.muted} value={query} onChangeText={setQuery} style={styles.input} />}
        {tab === 'habits' && <Select label="Mostrar hábitos" value={status} onChange={setStatus} options={[{ value: 'all', label: 'Todos' }, { value: 'active', label: 'Activos' }, { value: 'archived', label: 'Archivados' }]} />}
        {model.error && <Action disabled={model.busy} icon="refresh-cw" onPress={() => { void model.refresh(); }}>Reintentar carga</Action>}
      </View>}
      ListEmptyComponent={model.ready && (tab === 'habits' || tab === 'categories') ? <EmptyState title={items.length ? 'Sin coincidencias' : categoryTab ? 'Todo empieza con una categoría' : 'Tu próxima rutina empieza aquí'} detail={items.length ? 'Prueba otro nombre o filtro.' : categoryTab ? 'Agrupa tus hábitos por áreas de tu vida.' : 'Crea un hábito y elige los días en que aparecerá.'} /> : undefined}
      renderItem={({ item }) => <View style={styles.listRow}>
        <View style={styles.row}><Icon name={categoryTab ? 'folder' : item.archived ? 'archive' : 'check-square'} />
          <View style={styles.rowLabel}><Text style={styles.title}>{item.title}</Text><Text style={styles.muted}>{item.subtitle}</Text></View>
          <RowMenu title={item.title} busy={model.busy} onOpen={target => { lastOpener.current = target; setActionError(null); setOptions(item); }} />
        </View>
      </View>} />
    <Sheet title={options?.title ?? 'Opciones'} visible={!!options} disabled={model.busy || preparing} returnFocus={!formOpen && archiveId === null && !deleting ? lastOpener : undefined} onClose={() => setOptions(null)}>
      {options && !options.archived && <Action icon="edit-3" disabled={model.busy || preparing} onPress={() => editItem(options)}>Editar</Action>}
      {!categoryTab && options && !options.archived && <Action icon="archive" disabled={model.busy || preparing} onPress={() => { setArchiveId(options.id); setOptions(null); }}>Archivar hábito</Action>}
      {options?.archived && <Action icon="rotate-ccw" disabled={model.busy || preparing} onPress={() => { if (options) void model.reactivate(options.id).then(ok => { if (ok) setOptions(null); }); }}>Reactivar hábito</Action>}
      <Action danger icon="trash-2" disabled={model.busy || preparing} onPress={() => { void prepareDelete(); }}>Eliminar definitivamente</Action>
      <Feedback busy={preparing} error={actionError ?? model.error} details={model.diagnostic} notice={null} />
    </Sheet>
    <Sheet title={categoryTab ? 'Eliminar categoría' : 'Eliminar hábito'} visible={!!deleting} disabled={model.busy} returnFocus={lastOpener} onClose={() => setDeleting(null)}>
      <Text style={styles.title}>{deleting?.title}</Text>
      <Text style={styles.text}>{categoryTab ? 'Solo se eliminará si no contiene hábitos ni referencias históricas.' : `Se eliminarán este hábito y sus ${deleting?.count ?? 0} registros. No se puede deshacer.`}</Text>
      <Feedback busy={model.busy} error={model.error} details={model.diagnostic} notice={null} />
      <Action danger icon="trash-2" disabled={model.busy} onPress={() => { if (deleting) void (categoryTab ? model.deleteCategory(deleting.id) : model.deleteHabit(deleting.id, deleting.count)).then(ok => { if (ok) { lastOpener.current = newButton.current; setDeleting(null); } }); }}>Confirmar eliminación</Action>
      <Action disabled={model.busy} onPress={() => setDeleting(null)}>Cancelar</Action>
    </Sheet>
    <Sheet title={`${editing !== undefined ? 'Editar' : 'Crear'} ${categoryTab ? 'categoría' : 'hábito'}`} visible={formOpen} disabled={model.busy} dirty={JSON.stringify([name, categoryId, frequency, weekly, kind, unit]) !== initialForm} returnFocus={lastOpener} footer={<Action selected icon="check" disabled={!model.ready || model.busy || !name.trim() || (!categoryTab && (!category || !frequency))} onPress={() => { void save(); }}>{editing !== undefined ? 'Guardar cambios' : categoryTab ? 'Crear categoría' : 'Crear hábito'}</Action>} onClose={() => { setFormOpen(false); reset(); }}>
      <View style={styles.fieldGroup}>
        <Text style={styles.title}>Nombre</Text>
        <TextInput accessibilityLabel={categoryTab ? 'Nombre de categoría' : 'Nombre del hábito'} value={name} onChangeText={setName}
          maxLength={categoryTab ? 60 : 120} editable={model.ready && !model.busy} style={styles.input}
          placeholder={categoryTab ? 'Ejemplo: Bienestar' : 'Ejemplo: Lectura'} placeholderTextColor={theme.colors.muted} />
        {!categoryTab && <>
          <Select label="Tipo de registro" value={kind} disabled={model.busy || measurementLocked} options={Object.entries(KIND_LABELS).map(([value, label]) => ({ value, label }))}
            onChange={value => { setKind(value as HabitKind); setUnit('count'); }} />
          {kind === 'quantity' && <UnitSelect value={unit ?? 'count'} disabled={model.busy || measurementLocked} existing={model.habits.filter(habit => habit.kind === 'quantity' && habit.unit !== null).map(habit => habit.unit!)} onChange={setUnit} />}
          {measurementLocked && <Text style={styles.muted}>Tipo y unidad protegidos porque ya existen registros.</Text>}
          <Select label="Categoría" value={String(category?.id ?? '')} disabled={model.busy} options={model.categories.map(item => ({ value: String(item.id), label: item.name }))} onChange={value => setCategoryId(Number(value))} />
          {!model.categories.length && <Text style={styles.error}>Crea primero una categoría desde Gestión.</Text>}
        </>}
      </View>
      {!categoryTab && <View style={styles.fieldGroup}>
        <Text style={styles.title}>¿Cuándo aparece?</Text>
        <View style={styles.toolbar}><Action selected={!weekly} disabled={model.busy} onPress={() => { setWeekly(false); setFrequency(DAILY); }}>Cada día</Action>
          <Action selected={weekly} disabled={model.busy} onPress={() => setWeekly(true)}>Elegir días</Action></View>
        {weekly && <View style={styles.toolbar}>{[1, 2, 3, 4, 5, 6, 0].map(day => <Action key={day} label={WEEKDAYS[day]} selected={!!(frequency & (1 << day))} disabled={model.busy} onPress={() => setFrequency(mask => mask ^ (1 << day))}>{WEEKDAYS[day].slice(0, 3)}</Action>)}</View>}
        {!frequency && <Text accessibilityRole="alert" style={styles.error}>Selecciona al menos un día.</Text>}
        {editing !== undefined && <Text style={styles.muted}>Nueva frecuencia desde {formatDate(nextLocalDate(model.date))}. Hoy no cambia.</Text>}
      </View>}
      <Feedback busy={model.busy} error={model.error} details={model.diagnostic} notice={null} />
      {model.error && <Action icon="refresh-cw" disabled={model.busy} onPress={() => { void model.refresh(); }}>Reintentar carga</Action>}

    </Sheet>
    <Sheet title="Archivar hábito" visible={archiveId !== null} disabled={model.busy} returnFocus={lastOpener} onClose={() => setArchiveId(null)}>
      <Icon name="archive" size={30} /><Text style={styles.title}>{model.habits.find(habit => habit.id === archiveId)?.title}</Text>
      <Text style={styles.text}>Dejará de aparecer en Hoy. Todos sus registros e información histórica se conservarán.</Text>
      <Feedback busy={model.busy} error={model.error} details={model.diagnostic} notice={null} />
      <Action danger icon="archive" disabled={model.busy} onPress={() => { if (archiveId !== null) void model.archive(archiveId).then(ok => { if (ok) { lastOpener.current = newButton.current; reset(); } }); }}>Confirmar archivado</Action>
      <Action disabled={model.busy} onPress={() => setArchiveId(null)}>Cancelar</Action>
    </Sheet>
  </Screen>;
}

function RowMenu({ title, busy, onOpen }: { title: string; busy: boolean; onOpen: (target: FocusTarget | null) => void }) {
  const opener = useRef<FocusTarget>(null);
  return <Action buttonRef={opener} quiet icon="more-horizontal" disabled={busy} label={'Opciones de ' + title} onPress={() => onOpen(opener.current)} />;
}
