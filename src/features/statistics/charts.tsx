import { useState } from 'react';
import { Text, Pressable, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { Action, Disclosure, Select, useDesign } from '@/features/habits/ui';
import { formatDate, inputDate } from '@/data/presentation';
import type { Counts } from '@/data/statistics';
import { seriesSegments, type DailyCounts } from '@/data/visual-analytics';

export const stateLabels: Record<keyof Counts, string> = { done: 'Realizados', pending: 'Pendientes', missing: 'Sin registro', rest: 'No programados', unknown: 'Información desconocida' };
export function Kpi({ label, value, detail }: { label: string; value: string; detail: string }) {
  const { styles, theme } = useDesign();
  return <View style={{ flexGrow: 1, flexBasis: '45%', minWidth: 120, padding: 12, gap: 4, backgroundColor: theme.colors.background, borderRadius: 12 }}>
    <Text style={styles.muted}>{label}</Text><Text style={styles.metric}>{value}</Text>{detail && <Text style={styles.muted}>{detail}</Text>}
  </View>;
}
export function StateDistribution({ counts }: { counts: Counts }) {
  const { styles, theme } = useDesign();
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const colors = { done: theme.colors.primary, pending: theme.colors.warning, missing: theme.colors.muted, rest: theme.colors.inputBorder, unknown: theme.colors.text };
  return <View style={{ gap: 8 }}>
    <Text style={styles.title}>Estados</Text>
    <Text style={styles.muted}>{total} días-hábito · incluye descansos y desconocidos</Text>
    <View aria-hidden style={{ flexDirection: 'row', height: 18, gap: 2 }}>{(Object.keys(counts) as (keyof Counts)[]).filter(key => counts[key] > 0).map(key =>
      <View key={key} style={{ flex: counts[key], backgroundColor: colors[key], borderRadius: 2 }} />)}</View>
    <View style={styles.row}>{(Object.keys(counts) as (keyof Counts)[]).map(key => <Text key={key} style={styles.muted}>{stateLabels[key]}: {counts[key]}</Text>)}</View>
    {!total && <Text style={styles.muted}>No hay información para representar.</Text>}
  </View>;
}
export function Bars({ rows, unit, formatMaximum, maximum }: { rows: { label: string; value: number | null; detail: string }[]; unit: string; formatMaximum?: (value: number) => string; maximum?: number }) {
  const { styles, theme } = useDesign();
  const max = maximum ?? Math.max(0, ...rows.map(row => row.value ?? 0));
  return <View style={{ gap: 12 }}><Text style={styles.muted}>Escala desde 0 hasta {max ? formatMaximum ? formatMaximum(max) : `${max.toLocaleString('es', { maximumFractionDigits: 6 })} ${unit}` : 'sin máximo positivo'}.</Text>
    {rows.map(row => <View key={row.label} style={{ gap: 4 }} accessible accessibilityLabel={`${row.label}: ${row.detail}`}>
      <Text style={styles.text}>{row.label}</Text><Text style={styles.muted}>{row.detail}</Text>
      {row.value !== null && <View aria-hidden style={{ height: 8, borderLeftWidth: 1, borderColor: theme.colors.inputBorder }}><View style={{ height: 8, width: `${max ? row.value / max * 100 : 0}%`, backgroundColor: theme.colors.primary }} /></View>}
    </View>)}
  </View>;
}
export type PlotPoint = { date: string; value: number | null; description: string };
/** Decorative SVG; exact observations are reachable through a labelled selector and optional list. */
export function TimeSeries({ points, unit, format }: { points: PlotPoint[]; unit: string; format: (value: number) => string }) {
  const { styles, theme } = useDesign();
  const [selected, setSelected] = useState('');
  const [list, setList] = useState(false);
  const [mode, setMode] = useState<'line' | 'bar'>('line');
  const max = Math.max(0, ...points.map(point => point.value ?? 0));
  const current = points.find(point => point.date === selected) ?? points[points.length - 1];
  const x = (index: number) => 12 + index * 276 / Math.max(1, points.length - 1);
  const y = (value: number) => 136 - (max ? value / max * 116 : 0);
  const segments = seriesSegments(points);
  return <View style={{ gap: 12 }}>
    <View style={styles.toolbar}><Action selected={mode === 'line'} onPress={() => setMode('line')}>Líneas</Action><Action selected={mode === 'bar'} onPress={() => setMode('bar')}>Barras</Action></View>
    <Text style={styles.muted}>0 — {max ? format(max) : `sin máximo positivo (${unit})`}</Text>
    {points.some(point => point.value !== null) ? <View aria-hidden>
      <Svg width="100%" height={160} viewBox="0 0 300 160" preserveAspectRatio="none">
        <Line x1={12} y1={136} x2={288} y2={136} stroke={theme.colors.inputBorder} strokeWidth={1} />
        <Line x1={12} y1={20} x2={12} y2={136} stroke={theme.colors.inputBorder} strokeWidth={1} />
        {mode === 'line' && segments.filter(segment => segment.length > 1).map((segment, index) => <Polyline key={index} points={segment.map(point => `${x(point.index)},${y(point.value)}`).join(' ')} fill="none" stroke={theme.colors.primary} strokeWidth={2} />)}
        {points.map((point, index) => point.value === null ? null : mode === 'line' || point.value === 0
          ? <Circle key={point.date} cx={x(index)} cy={y(point.value)} r={point.date === current?.date ? 4 : 2.5} fill={theme.colors.primary} />
          : <Line key={point.date} x1={x(index)} y1={136} x2={x(index)} y2={y(point.value)} stroke={theme.colors.primary} strokeWidth={Math.min(8, 180 / points.length)} />)}
      </Svg>
    </View> : <Text style={styles.muted}>Sin valores en este período.</Text>}
    {!!points.length && <><View style={[styles.row, { justifyContent: 'space-between' }]}><Text style={styles.muted}>{inputDate(points[0].date)}</Text><Text style={styles.muted}>{inputDate(points[points.length - 1].date)}</Text></View>
      <Disclosure title="Sobre esta serie"><Text style={styles.muted}>Fechas locales y valores reales, incluido cero. Los huecos no se conectan. Elige una fecha para consultar el valor exacto.</Text></Disclosure>
      <Select label="Observación por fecha" value={current?.date ?? ''} options={points.map(point => ({ value: point.date, label: inputDate(point.date) }))} onChange={setSelected} />
      {current && <Text accessibilityLiveRegion="polite" style={styles.text}>{formatDate(current.date)} · {current.description}</Text>}
      <Action selected={list} onPress={() => setList(!list)}>{list ? 'Ocultar valores' : 'Ver lista de valores'}</Action>
      {list && points.map(point => <Text key={point.date} style={styles.text}>{inputDate(point.date)} · {point.description}</Text>)}</>}
  </View>;
}
export function DensityMap({ days, onSelect }: { days: DailyCounts[]; onSelect?: (date: string) => void }) {
  const { styles, theme } = useDesign();
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<string>();
  const columns = Math.max(1, Math.min(7, Math.floor((width || 288) / (52 * fontScale))));
  const max = Math.max(0, ...days.map(day => day.recorded)), threshold = Math.max(1, Math.ceil(max / 2));
  const chosen = days.find(day => day.date === selected);
  if (!days.some(day => day.recorded + day.missing + day.rest + day.unknown > 0)) {
    return <Text style={styles.muted}>Sin información de hábitos para representar en este período.</Text>;
  }
  return <View style={{ gap: 12 }} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    <Text style={styles.muted}>Registros por fecha. {max ? `Suave: 1–${threshold}; intenso: más de ${threshold}. Máximo ${max}.` : 'Sin registros: sin escala de intensidad.'}</Text>
    <Disclosure title="Símbolos del mapa"><Text style={styles.muted}>Cuenta entradas de cualquier estado, no cumplimiento. 0: sin registro en día programado · —: no programado · ?: información incompleta · ∅: sin información de hábitos.</Text></Disclosure>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>{days.map(day => {
      const strong = day.recorded > threshold;
      const mark = day.recorded ? String(day.recorded) : day.unknown ? '?' : day.missing ? '0' : day.rest ? '—' : '∅';
      return <Pressable key={day.date} accessibilityRole="button" accessibilityLabel={`${formatDate(day.date)}, ${day.recorded} registros, ${day.missing} sin registro, ${day.rest} no programados, ${day.unknown} desconocidos`}
        accessibilityState={{ selected: day.date === selected }} onPress={() => { setSelected(day.date); onSelect?.(day.date); }}
        style={({ pressed }) => ({ width: `${100 / columns - 2}%`, minHeight: 60, minWidth: 48, padding: 4, gap: 2, borderRadius: 8, alignItems: 'center', justifyContent: 'center', borderWidth: day.date === selected ? 2 : 1, borderColor: pressed || day.date === selected ? theme.colors.text : theme.colors.inputBorder, backgroundColor: strong ? theme.colors.primary : day.recorded ? theme.colors.tint : theme.colors.surface })}>
        <Text style={[styles.muted, { maxWidth: '100%', textAlign: 'center' }, strong && { color: theme.colors.onPrimary }]}>{inputDate(day.date).slice(0, 5)}</Text><Text style={[styles.text, { maxWidth: '100%', textAlign: 'center', color: strong ? theme.colors.onPrimary : theme.colors.text }]}>{mark}</Text>
      </Pressable>;
    })}</View>
    {chosen && <Text accessibilityLiveRegion="polite" style={styles.text}>{formatDate(chosen.date)} · {chosen.done} realizados · {chosen.pending} pendientes · {chosen.missing} sin registro · {chosen.rest} no programados · {chosen.unknown} desconocidos.</Text>}
  </View>;
}
