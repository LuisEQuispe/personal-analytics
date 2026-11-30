import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { formatNumericIndicator, formatValue } from '@/data/measurements';
import { inputDate } from '@/data/presentation';
import type { NumericDay, readQuantitativeStatistics } from '@/data/quantitative-statistics';
import { median, numericWeekdays } from '@/data/visual-analytics';
import { WEEKDAYS } from '@/data/schedules';
import { Action, Disclosure, Select, useDesign } from '@/features/habits/ui';
import { Bars, Kpi, TimeSeries } from './charts';

const absent: Record<Exclude<NumericDay['state'], 'value' | 'zero'>, string> = {
  noValue: 'Sin valor (entrada existente)', missing: 'Sin registro', rest: 'No programado', unknown: 'Información desconocida', outside: 'Fuera de vigencia', excluded: 'Otra categoría (excluido)',
};
export function QuantitativePanel({ data }: { data: Awaited<ReturnType<typeof readQuantitativeStatistics>> }) {
  const { styles } = useDesign();
  const [view, setView] = useState('evolution');
  const [additive, setAdditive] = useState(false);
  const { habit, summary, series } = data;
  const analysis = useMemo(() => ({ median: median(series.filter(day => day.state === 'zero' || day.state === 'value').map(day => day.value!)), weekdays: numericWeekdays(series) }), [series]);
  const format = (value: number | null, fractional = false) => formatNumericIndicator(habit, value, fractional);
  const measured = (day: NumericDay) => day.state === 'zero' || day.state === 'value';
  const description = (day: NumericDay) => (measured(day) ? formatValue(habit.kind, habit.unit, day.value) + (day.state === 'zero' ? ' · cero real' : '') : absent[day.state as keyof typeof absent])
    + (day.completed === null ? '' : day.completed ? ' · Realizado' : ' · Pendiente');
  return <View style={styles.fieldGroup}>
    <Text accessibilityRole="header" style={styles.title}>Mediciones · {habit.title}</Text>
    <Text style={styles.muted}>{summary.count} valores registrados · incluye ceros</Text>
    {!summary.count && <Text style={styles.text}>Sin mediciones en este período. Los indicadores numéricos no están disponibles.</Text>}
    <View style={styles.row}>
      {[['Promedio', summary.average, true], ['Mediana', analysis.median, analysis.median !== null && !Number.isInteger(analysis.median)], ['Mínimo', summary.min, false], ['Máximo', summary.max, false]].map(([label, value, fractional]) =>
        <Kpi key={String(label)} label={String(label)} value={format(value as number | null, !!fractional)} detail={label === 'Promedio' ? summary.count + ' valores' : ''} />)}
      {(habit.kind === 'duration' || additive) && <Kpi label="Total registrado" value={format(summary.total)} detail={habit.kind === 'duration' ? 'Suma de duraciones diarias' : 'Suma habilitada para mediciones acumulables'} />}
    </View>
    {habit.kind === 'quantity' && <><Action selected={additive} onPress={() => setAdditive(!additive)}>{additive ? 'Ocultar suma' : 'Sumar cantidades diarias'}</Action>
      <Text style={styles.muted}>Solo valores que se puedan sumar; no saldos ni lecturas acumuladas.</Text></>}
    <Disclosure title="Qué incluyen las mediciones"><Text style={styles.muted}>Valores de realizados y pendientes, incluidos ceros. Se excluyen valores ausentes y días sin entrada. Estados y valores son independientes. «≈» indica aproximación; se conservan milésimas y segundos, sin mezclar hábitos. Mediana: valor central ordenado.</Text></Disclosure>
    <Select label="Explorar mediciones" value={view} options={[{value:'evolution',label:'Evolución temporal'},{value:'week',label:'Promedio por día de semana'},{value:'data',label:'Registros y nombres históricos'}]} onChange={setView} />
    {view === 'evolution' && <TimeSeries points={series.map(day => ({date:day.date,value:measured(day)?day.value:null,description:description(day)}))} unit={habit.unit ?? ''} format={value => format(value)} />}
    {view === 'week' && <Bars unit={habit.unit ?? ''} formatMaximum={value => format(value,true)} rows={[1,2,3,4,5,6,0].map(day => { const row=analysis.weekdays[day]; return {label:WEEKDAYS[day],value:row.average,detail:format(row.average,true) + ' · ' + row.count + ' observaciones'}; })} />}
    {view === 'data' && series.map(day => <View key={day.date} style={{gap:4,paddingVertical:8}}><Text style={styles.text}>{inputDate(day.date)} · {description(day)}</Text>{day.completed !== null && <Text style={styles.muted}>{day.title} · {day.categoryName} · nombres guardados</Text>}</View>)}
  </View>;
}
