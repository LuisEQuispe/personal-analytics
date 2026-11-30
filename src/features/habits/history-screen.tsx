import { useRef, useState } from 'react';
import { FlatList, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { localDate, validateLocalDate, shiftDay, shiftMonth } from '@/data/dates';
import { formatDate, formatMonth, inputDate, parseInputDate } from '@/data/presentation';
import { Calendar } from './calendar';
import { historyState } from '@/data/history';
import { useHistory } from '@/hooks/use-history';
import { Screen, Action, Disclosure, EmptyState, Feedback, Icon, PageTitle, Select, Sheet, type FocusTarget, useDesign } from './ui';
import { type Counts } from '@/data/statistics';
import { stateLabels } from '@/features/statistics/charts';
import { formatValue } from '@/data/measurements';

export default function HistoryScreen() {
  const { styles, theme } = useDesign();
  const params = useLocalSearchParams<{date?:string;habit?:string;category?:string}>();
  let date = localDate();
  try { if (params.date) { validateLocalDate(params.date); if (params.date <= date) date = params.date; } } catch { /* Invalid route dates cannot reach SQL. */ }
  const habitId = /^\d+$/.test(params.habit ?? '') && Number.isSafeInteger(Number(params.habit)) && Number(params.habit) > 0 ? Number(params.habit) : undefined;
  const categoryId = /^\d+$/.test(params.category ?? '') && Number.isSafeInteger(Number(params.category)) && Number(params.category) > 0 ? Number(params.category) : undefined;
  const [state, setState] = useState('all');
  const [filters, setFilters] = useState(false);
  const [input, setInput] = useState(inputDate(date));
  const [jumpOpen, setJumpOpen] = useState(false);
  const jumpOpener = useRef<FocusTarget>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const model = useHistory(date, { habitId, categoryId });
  const summary = model.data?.month.daily.find(day => day.date === date);
  const items = (model.data?.items ?? []).filter(item => state === 'all' || historyState(item) === state);
  const today = localDate();
  const previous = shiftDay(date, -1), next = shiftDay(date, 1);
  const previousMonth = shiftMonth(date, -1), nextMonth = shiftMonth(date, 1);
  function select(value: string) { router.setParams({ date: value }); setInput(inputDate(value)); setInputError(null); }
  function jump() {
    try { const parsed = parseInputDate(input); if (parsed > today) throw new Error(); select(parsed); setJumpOpen(false); }
    catch { setInputError('Escribe una fecha válida como día/mes/año, hasta hoy.'); }
  }
  return <Screen edges={['left', 'right']} style={styles.safe}>
    <FlatList data={items} keyExtractor={item => String(item.id)} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}
      ListHeaderComponent={<View style={{ gap: 12 }}>
        <PageTitle title="Historial" />
        <View style={[styles.fieldGroup, { padding: 0, overflow: 'hidden' }]}>
          <View style={[styles.row, { padding: 8 }]}>
            <Action icon="chevron-left" disabled={!previousMonth} label="Mes anterior" onPress={() => previousMonth && select(previousMonth)} />
            <Text accessibilityRole="header" style={[styles.title, { flex: 1, textAlign: 'center' }]}>{formatMonth(date)}</Text>
            <Action icon="chevron-right" disabled={!nextMonth || nextMonth.slice(0, 7) > today.slice(0, 7)} label="Mes siguiente" onPress={() => nextMonth && select(nextMonth > today ? today : nextMonth)} />
          </View>
          <Calendar loading={model.busy || !model.data} date={date} today={today} days={model.data?.month.daily ?? []} recorded={model.data?.recorded ?? []} onSelect={select} />
          <View style={[styles.row, { padding: 12, borderTopWidth: 1, borderColor: theme.colors.border }]}>
            <Disclosure title="Símbolos del calendario"><Text style={styles.muted}>R: registros · 0: sin registro · —: no programado · ?: información incompleta · ∅: sin información. Subrayado: hoy · ✓: seleccionada · tachado: futuro.</Text></Disclosure>
          </View>
        </View>
        <View style={styles.toolbar}>
          <Action icon="chevron-left" disabled={!previous} label="Día anterior" onPress={() => previous && select(previous)} />
          <View style={styles.rowLabel}><Text accessibilityLiveRegion="polite" style={styles.title}>{formatDate(date)}</Text></View>
          <Action icon="chevron-right" disabled={!next || next > today} label="Día siguiente" onPress={() => next && select(next)} />
        </View>
        <View style={styles.toolbar}><Action buttonRef={jumpOpener} icon="calendar" onPress={() => { setInput(inputDate(date)); setJumpOpen(true); }}>Elegir fecha</Action><Action onPress={() => select(today)}>Hoy</Action></View>
        <Action icon="sliders" selected={filters} onPress={()=>setFilters(!filters)}>Filtros{habitId || categoryId || state !== 'all' ? ' activos' : ''}</Action>
        {(habitId || categoryId || state !== 'all') && <Action onPress={()=>{router.setParams({habit:'',category:''});setState('all');}}>Limpiar filtros</Action>}
        {filters && model.choices && <View style={styles.fieldGroup}>
          <Select label="Hábito" value={habitId===undefined?'':String(habitId)} options={[{value:'',label:'Todos los hábitos'},...model.choices.habits.map(habit=>({value:String(habit.id),label:habit.name+(habit.archived?' · archivado':'')}))]} onChange={value=>router.setParams({habit:value})} />
          <Select label="Categoría guardada" value={categoryId===undefined?'':String(categoryId)} options={[{value:'',label:'Todas las categorías'},...model.choices.categories.map(category=>({value:String(category.id),label:category.name}))]} onChange={value=>router.setParams({category:value})} />
          <Select label="Estado en la lista del día" value={state} options={[{value:'all',label:'Todos los estados'},...Object.values(stateLabels).map(label=>({value:label==='Realizados'?'Realizado':label==='Pendientes'?'Pendiente':label==='No programados'?'No programado':label,label}))]} onChange={setState} />
          <Disclosure title="Sobre los filtros"><Text style={styles.muted}>Estado filtra solo la lista. Los hábitos se eligen por su nombre actual, incluidos archivados. Categoría usa el nombre guardado en cada registro; no se atribuye a días sin entrada.</Text></Disclosure>
        </View>}
        {habitId && <Action icon="bar-chart-2" onPress={()=>router.navigate({pathname:'/statistics',params:{habit:String(habitId),category:categoryId?String(categoryId):''}})}>Analizar este hábito</Action>}
        {summary && <View style={styles.fieldGroup}><Text style={styles.title}>{summary.recorded} registros{habitId ? ' · hábito seleccionado' : ''}</Text>
          <View style={styles.row}>{(Object.keys(stateLabels) as (keyof Counts)[]).map(key=><Text key={key} style={styles.muted}>{stateLabels[key]}: {summary[key]}</Text>)}</View>
        </View>}
        <Feedback busy={model.busy} error={model.error} notice={null} />
        {model.error && <Action icon="refresh-cw" disabled={model.busy} onPress={() => { void model.refresh(); }}>Reintentar</Action>}
        {model.data?.items.some(item => !item.hasSnapshot) && <Text style={styles.muted}>«Actual» indica que no se guardaron los nombres de ese día; no se reconstruye esa información.</Text>}
        {model.data?.incomplete && <Text style={styles.muted}>De algunos hábitos antiguos solo se conservan los días con registro.</Text>}
      </View>}
      ListEmptyComponent={!model.busy && !model.error ? <EmptyState icon="calendar" title="Sin resultados" detail="Prueba otra fecha o filtros." /> : undefined}
      renderItem={({ item, index }) => <View style={{gap:8}}>
        {(index === 0 || items[index-1].categoryName !== item.categoryName) && <Text accessibilityRole="header" style={styles.category}>{item.categoryName}{!item.hasSnapshot ? ' · actual' : ''}</Text>}
        <View style={styles.listRow}>
        <View style={styles.row}><Icon name={item.completed === 1 ? 'check-circle' : item.completed === 0 ? 'clock' : item.scheduled === 0 ? 'minus-circle' : 'circle'} />
          <View style={styles.rowLabel}><Text style={styles.title}>{item.title}</Text><Text style={[styles.muted, { color: item.completed === 1 ? theme.colors.primary : item.completed === 0 ? theme.colors.warning : theme.colors.muted }]}>{historyState(item)}{!item.hasSnapshot ? ' · nombre actual' : ''}</Text></View>
          <Action icon="calendar" label={'Ver historial individual de '+item.title} onPress={()=>{router.setParams({habit:String(item.id)});setFilters(true);}} /></View>
        {item.hasSnapshot === 1 && item.kind !== 'boolean' && <Text style={styles.text}>{formatValue(item.kind, item.unit, item.value)}</Text>}
      </View></View>} />
    <Sheet visible={jumpOpen} title="Ir a una fecha" returnFocus={jumpOpener} onClose={() => setJumpOpen(false)}>
      <Text style={styles.text}>Día / mes / año</Text>
      <TextInput accessibilityLabel="Fecha del historial, día mes y año" value={input} onChangeText={setInput} maxLength={10} autoCapitalize="none" autoCorrect={false} placeholder="dd/mm/aaaa" placeholderTextColor={theme.colors.muted} style={styles.input} onSubmitEditing={jump} />
      {inputError && <Text accessibilityRole="alert" style={styles.error}>{inputError}</Text>}
      <Action selected icon="arrow-right" onPress={jump}>Ir a fecha</Action>
    </Sheet>
  </Screen>;
}
