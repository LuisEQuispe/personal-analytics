import { useRef, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { inputDate, parseInputDate } from '@/data/presentation';
import { localDate } from '@/data/dates';
import { statisticsPeriod, validateStatisticsQuery, type Period } from '@/data/statistics';
import { WEEKDAYS } from '@/data/schedules';
import { useStatistics } from '@/hooks/use-statistics';
import { Screen, Action, Disclosure, EmptyState, Feedback, PageTitle, Select, Sheet, type FocusTarget, useDesign } from '@/features/habits/ui';
import { QuantitativePanel } from './quantitative-panel';
import { Bars, DensityMap, Kpi, StateDistribution, TimeSeries } from './charts';

const percent = (value: number | null) => value === null ? 'No disponible' : Math.round(value * 100) + ' %';
export default function StatisticsScreen() {
  const { styles, theme } = useDesign();
  const params = useLocalSearchParams<{habit?:string;category?:string}>();
  const habitId = /^\d+$/.test(params.habit ?? '') && Number.isSafeInteger(Number(params.habit)) && Number(params.habit) > 0 ? Number(params.habit) : undefined;
  const [period, setPeriod] = useState<Period>('7');
  const [custom, setCustom] = useState<{first:string;last:string}>();
  const categoryId = /^\d+$/.test(params.category ?? '') && Number.isSafeInteger(Number(params.category)) && Number(params.category) > 0 ? Number(params.category) : undefined;
  const [view, setView] = useState('evolution');
  const [rangeOpen, setRangeOpen] = useState(false);
  const [firstInput, setFirstInput] = useState('');
  const [lastInput, setLastInput] = useState('');
  const [rangeError, setRangeError] = useState<string|null>(null);
  const [exploreStates, setExploreStates] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const rangeButton = useRef<FocusTarget>(null);
  const model = useStatistics(period, { habitId, categoryId }, custom);
  const data = model.data, choices = model.choices;
  const activeView = habitId && view === 'category' ? 'evolution' : view;
  const selected = choices?.habits.find(habit => habit.id === habitId);
  function applyRange() {
    try { const range={first:parseInputDate(firstInput),last:parseInputDate(lastInput)};validateStatisticsQuery(range.first,range.last,{},localDate(),90);setCustom(range);setRangeOpen(false);setRangeError(null); }
    catch(cause) { setRangeError(cause instanceof Error ? cause.message : 'Revisa las fechas.'); }
  }
  return <Screen edges={['left','right']} style={styles.safe}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <PageTitle title="Estadísticas" />
    <View style={styles.toolbar}>{([['7','7 días'],['30','30 días'],['90','90 días'],['month','Mes actual']] as const).map(([value,label]) => <Action key={value} selected={!custom && period===value} onPress={()=>{setPeriod(value);setCustom(undefined);}}>{label}</Action>)}
      <Action buttonRef={rangeButton} selected={!!custom} icon="calendar" onPress={()=>{const range=custom ?? statisticsPeriod(period);setFirstInput(inputDate(range.first));setLastInput(inputDate(range.last));setRangeError(null);setRangeOpen(true);}}>Rango</Action></View>
    <Action quiet icon="filter" selected={filtersOpen} disabled={!choices} label={filtersOpen ? 'Ocultar filtros' : habitId || categoryId ? 'Mostrar filtros activos' : 'Mostrar filtros'} onPress={() => setFiltersOpen(!filtersOpen)}>{habitId || categoryId ? 'Filtros activos' : 'Filtros'}</Action>
    {filtersOpen && choices && <>
      <Select label="Hábito" value={habitId===undefined?'':String(habitId)} options={[{value:'',label:'Resumen general'},...choices.habits.map(habit=>({value:String(habit.id),label:habit.name+(habit.archived?' · archivado':'')}))]} onChange={value=>router.setParams({habit:value})} />
      <Select label="Categoría histórica" value={categoryId===undefined?'':String(categoryId)} options={[{value:'',label:'Todas las categorías'},...choices.categories.map(category=>({value:String(category.id),label:category.name}))]} onChange={value=>router.setParams({category:value})} />
    </>}
    <Feedback busy={model.busy} error={model.error} notice={null} />
    {model.error && <Action icon="refresh-cw" disabled={model.busy} onPress={()=>{void model.refresh();}}>Reintentar</Action>}
    {data && <>
      <Text style={styles.muted}>{inputDate(data.first)} — {inputDate(data.last)}</Text>
      {selected && <View style={styles.row}><Text style={styles.title}>{selected.name}</Text><Action icon="calendar" onPress={()=>router.navigate({pathname:'/history',params:{habit:String(habitId),date:data.last,category:categoryId?String(categoryId):''}})}>Ver historial individual</Action></View>}
      <View style={styles.fieldGroup}><View style={styles.row}>
        <Kpi label="Realizados" value={percent(data.doneAmongRecorded)} detail={data.counts.done+' / '+data.recorded+' registros'} />
        <Kpi label="Cobertura de registros" value={categoryId===undefined?percent(data.coverage):'No determinable'} detail={categoryId===undefined?data.recorded+' / '+data.observable+' días-hábito observables':'No se conserva categoría en días sin entrada'} />
      </View><StateDistribution counts={data.counts} /></View>
      {!!data.counts.unknown && <Text style={styles.muted}>{data.counts.unknown} días-hábito con información incompleta; quedan fuera de los denominadores.</Text>}
      {categoryId!==undefined && <Text style={styles.muted}>Categoría: solo nombres guardados. Los días sin entrada no son atribuibles.</Text>}
      {data.quantitative && <QuantitativePanel key={habitId} data={data.quantitative} />}
      {data.quantitative && <Action icon="calendar" selected={exploreStates} onPress={()=>setExploreStates(!exploreStates)}>Explorar calendario y estados</Action>}
      {(!data.quantitative || exploreStates) && <View style={styles.fieldGroup}>
        <Select label={habitId?'Explorar estados del hábito':'Explorar registros'} value={activeView} options={[{value:'evolution',label:'Evolución temporal'},{value:'density',label:'Calendario de densidad'},{value:'week',label:'Días de la semana'},...(!habitId?[{value:'category',label:'Comparar categorías'}]:[])]} onChange={setView} />
        {activeView==='evolution' && <TimeSeries points={data.daily.map(day=>({date:day.date,value:day.recorded || day.missing || day.rest ? day.recorded : null,description:day.recorded+' entradas reales · '+day.done+' realizadas · '+day.pending+' pendientes · '+day.missing+' sin registro · '+day.rest+' no programados · '+day.unknown+' desconocidos'}))} unit="registros" format={value=>value+' registros'} />}
        {activeView==='density' && <DensityMap days={data.daily} onSelect={date=>router.navigate({pathname:'/history',params:{date,habit:habitId?String(habitId):'',category:categoryId?String(categoryId):''}})} />}
        {activeView==='week' && <><Text style={styles.muted}>Registros por fecha con información, incluidos descansos.</Text><Bars unit="registros por fecha" rows={[1,2,3,4,5,6,0].map(day=>{const row=data.weekdays[day];return{label:WEEKDAYS[day],value:row.knownDays?row.recorded/row.knownDays:null,detail:row.knownDays?row.recorded+' entradas / '+row.knownDays+' fechas con información ('+row.days+' en el período)':'No disponible · sin fechas con información'};})} /></>}
        {activeView==='category' && !habitId && <><Text style={styles.muted}>Realizados / registros de cada categoría histórica.</Text>
          <Bars maximum={100} unit="% de sus registros" rows={data.categoryComparisons.map(category=>({label:category.name,value:category.recorded?category.done/category.recorded*100:null,detail:category.done+' realizados / '+category.recorded+' registros · '+percent(category.recorded?category.done/category.recorded:null)}))} />
          {!data.categoryComparisons.length && <Text style={styles.muted}>Sin entradas atribuibles a categorías en este período.</Text>}</>}
      </View>}
      {!data.observable && !data.counts.rest && !data.counts.unknown && <EmptyState icon="bar-chart-2" title="Sin información en este período" detail="Prueba otras fechas o filtros; no se interpreta como incumplimiento." />}
      <Disclosure title="Cómo leer los indicadores"><Text style={styles.muted}>Realizados = realizados / (realizados + pendientes). Cobertura = registros / (registros + sin registro), sin categoría filtrada. Descanso y desconocidos quedan fuera; ausencia no equivale a pendiente. Una entrada sin valor cuenta como registro. Las mediciones incluyen ambos estados y excluyen valores ausentes. Densidad cuenta entradas, no productividad. Categoría usa nombres guardados; el selector de hábitos usa nombres actuales e incluye archivados. Por día de semana se excluyen fechas sin información y cada día tiene su denominador. Los extremos de las fechas se incluyen.</Text></Disclosure>
    </>}
  </ScrollView>
  <Sheet title="Elegir período" visible={rangeOpen} returnFocus={rangeButton} onClose={()=>setRangeOpen(false)} footer={<Action selected onPress={applyRange}>Aplicar período</Action>}>
    <Text style={styles.text}>Desde · día/mes/año</Text><TextInput accessibilityLabel="Inicio del período" value={firstInput} onChangeText={setFirstInput} maxLength={10} placeholder="dd/mm/aaaa" placeholderTextColor={theme.colors.muted} style={styles.input} />
    <Text style={styles.text}>Hasta · día/mes/año</Text><TextInput accessibilityLabel="Fin del período" value={lastInput} onChangeText={setLastInput} maxLength={10} placeholder="dd/mm/aaaa" placeholderTextColor={theme.colors.muted} style={styles.input} />
    <Text style={styles.muted}>De 1 a 90 días, hasta hoy. Los extremos se incluyen.</Text>{rangeError && <Text accessibilityRole="alert" style={styles.error}>{rangeError}</Text>}
  </Sheet></Screen>;
}
