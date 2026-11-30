import { type ComponentProps, type PropsWithChildren, type ReactNode, type RefObject, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useColorScheme } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { useIsFocused } from 'expo-router';

import { tokens, palettes, type Theme } from './design-tokens';
import { appearanceStore } from '@/services/appearance-storage';

function createStyles(theme: Theme) {
  const c = theme.colors;
  const { space, type, radii, touch } = theme;
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.background },
    content: { padding: space.md, paddingBottom: space.xl, gap: space.sm, width: '100%', maxWidth: 760, alignSelf: 'center' },
    row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
    rowLabel: { flexBasis: 0, flexGrow: 1, flexShrink: 1, minWidth: 100 },
    fieldGroup: { padding: space.md, backgroundColor: c.surface, borderRadius: radii.card, borderWidth: 1, borderColor: c.border, gap: space.sm },
    toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
    heading: { fontSize: type.heading, letterSpacing: -0.8, color: c.text, fontWeight: '700' },
    title: { fontSize: type.title, color: c.text, fontWeight: '600', flexShrink: 1 },
    text: { fontSize: type.body, color: c.text, flexShrink: 1, lineHeight: 22 },
    muted: { fontSize: type.small, color: c.muted, lineHeight: 20, flexShrink: 1 },
    eyebrow: { fontSize: 12, letterSpacing: 1.3, color: c.primary, fontWeight: '700' },
    category: { fontSize: 14, fontWeight: '700', color: c.muted, paddingTop: 18, paddingBottom: 10 },
    card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: radii.card, padding: space.md, gap: space.sm, marginBottom: space.xs },
    listRow: { backgroundColor: c.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border, paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.sm },
    input: { minHeight: touch, minWidth: touch, borderRadius: radii.small, borderWidth: 1, borderColor: c.inputBorder, padding: space.md, fontSize: 16, color: c.text, backgroundColor: c.surface },
    action: { minHeight: touch, minWidth: touch, maxWidth: '100%', borderWidth: 1, borderColor: c.inputBorder, backgroundColor: c.surface, borderRadius: radii.small, paddingHorizontal: space.md, paddingVertical: space.sm, justifyContent: 'center', alignItems: 'center', flexDirection: 'row', gap: space.sm },
    actionText: { fontSize: 14, fontWeight: '600', color: c.primary, flexShrink: 1, textAlign: 'center' },
    selected: { backgroundColor: c.primary, borderColor: c.primary },
    selectedText: { color: c.onPrimary },
    dim: { opacity: 0.5 },
    error: { color: c.error, fontSize: type.body, lineHeight: 22 },
    rule: { height: 1, backgroundColor: c.border },
    metric: { fontSize: type.metric, color: c.text, fontWeight: '700', letterSpacing: -1 },
    badge: { flexDirection: 'row', gap: 6, alignItems: 'center', alignSelf: 'flex-start', paddingVertical: 5, paddingHorizontal: 9, borderRadius: radii.pill, backgroundColor: c.tint },
  });
}
const systems = Object.fromEntries(Object.entries(palettes).map(([key, colors]) => {
  const theme = { ...tokens, colors, dark: key === 'dark' };
  return [key, { theme, styles: createStyles(theme) }];
})) as Record<'light' | 'dark', { theme: Theme; styles: ReturnType<typeof createStyles> }>;
export function useDesign() {
  const { preference } = useSyncExternalStore(appearanceStore.subscribe, appearanceStore.getSnapshot);
  const system = useColorScheme();
  return systems[(preference === 'system' ? system : preference) === 'dark' ? 'dark' : 'light'];
}
export function Screen(props: ComponentProps<typeof SafeAreaView>) {
  const focused = useIsFocused();
  return <SafeAreaView {...props} aria-hidden={!focused} accessibilityElementsHidden={!focused} importantForAccessibility={focused ? 'auto' : 'no-hide-descendants'} />;
}
export type IconName = React.ComponentProps<typeof Feather>['name'];
export function Icon({ name, color, size = 20 }: { name: IconName; color?: React.ComponentProps<typeof Feather>['color']; size?: number }) {
  const { theme } = useDesign();
  return <View aria-hidden pointerEvents="none"><Feather name={name} size={size} color={color ?? theme.colors.primary} accessible={false} /></View>;
}
export type FocusTarget = React.ComponentRef<typeof View>;
export function focusControl(target: FocusTarget | null) {
  if (!target) return;
  if (Platform.OS === 'web') target.focus();
  else AccessibilityInfo.sendAccessibilityEvent(target, 'focus');
}
export function Action({ children, onPress, disabled = false, selected = false, label, icon, danger = false, buttonRef, hint, quiet = false }: PropsWithChildren<{
  onPress: () => void; disabled?: boolean; selected?: boolean; label?: string; icon?: IconName; danger?: boolean; buttonRef?: RefObject<FocusTarget | null>; hint?: string; quiet?: boolean;
}>) {
  const { styles, theme } = useDesign();
  return <Pressable ref={buttonRef} accessibilityHint={hint} accessibilityRole="button" accessibilityLabel={label ?? (typeof children === 'string' ? children : undefined)} accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.action, quiet && !selected && { backgroundColor: 'transparent', borderColor: 'transparent' }, selected && styles.selected, danger && !quiet && { borderColor: theme.colors.error }, disabled && styles.dim, pressed && !disabled && { backgroundColor: selected ? theme.colors.primary : theme.colors.tint, borderColor: theme.colors.text }]}>
    {icon && <Icon name={icon} color={selected ? theme.colors.onPrimary : danger ? theme.colors.error : theme.colors.primary} />}
    {children != null && <Text style={[styles.actionText, danger && { color: theme.colors.error }, selected && styles.selectedText]}>{children}</Text>}
  </Pressable>;
}
export function Feedback({ busy, error, notice, details }: { busy: boolean; error: string | null; notice: string | null; details?: string | null }) {
  const [expanded, setExpanded] = useState(false);
  const { styles, theme } = useDesign();
  if (!busy && !error && !notice) return null;
  return <View style={{ gap: 8 }}>
    {busy && <ActivityIndicator accessibilityLabel="Cargando datos locales" color={theme.colors.primary} />}
    {error && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text>}
    {notice && <Text accessibilityLiveRegion="polite" style={styles.muted}>{notice}</Text>}
    {error && details && <><Action icon="info" selected={expanded} onPress={() => setExpanded(!expanded)}>{expanded ? 'Ocultar detalle técnico' : 'Ver detalle técnico'}</Action>
      {expanded && <Text selectable style={styles.muted}>{details}</Text>}</>}
  </View>;
}
export function PageTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  const { styles } = useDesign();
  return <View style={{ gap: 4, paddingTop: 8, paddingBottom: 8 }}>
    <Text accessibilityRole="header" style={styles.heading}>{title}</Text>{subtitle && <Text style={styles.muted}>{subtitle}</Text>}</View>;
}
export function Disclosure({ title, children }: PropsWithChildren<{ title: string }>) {
  const { styles } = useDesign();
  const [open, setOpen] = useState(false);
  return <View style={{ gap: 8 }}>
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={[styles.action, { alignSelf: 'flex-start' }]}>
      <Icon name={open ? 'chevron-up' : 'info'} /><Text style={styles.actionText}>{title}</Text>
    </Pressable>
    {open && children}
  </View>;
}
export function EmptyState({ title, detail, icon = 'inbox' }: { title: string; detail: string; icon?: IconName }) {
  const { styles } = useDesign();
  return <View style={[styles.fieldGroup, { alignItems: 'center', paddingVertical: 28 }]}><Icon name={icon} size={28} />
    <Text style={styles.title}>{title}</Text><Text style={[styles.muted, { textAlign: 'center' }]}>{detail}</Text></View>;
}
export function Sheet({ title, visible, onClose, children, disabled = false, dirty = false, footer, returnFocus }: PropsWithChildren<{
  title: string; visible: boolean; onClose: () => void; disabled?: boolean; dirty?: boolean; footer?: ReactNode; returnFocus?: RefObject<FocusTarget | null>;
}>) {
  const { styles, theme } = useDesign();
  const [discard, setDiscard] = useState(false);
  const heading = useRef<FocusTarget>(null);
  const wasVisible = useRef(false);
  const pendingFocus = useRef(false);
  useEffect(() => {
    const closing = wasVisible.current && !visible;
    wasVisible.current = visible;
    if (closing) pendingFocus.current = true;
    if (!visible && !disabled && pendingFocus.current) {
      const frame = requestAnimationFrame(() => { pendingFocus.current = false; focusControl(returnFocus?.current ?? null); });
      return () => cancelAnimationFrame(frame);
    }
  }, [visible, disabled, returnFocus]);
  function requestClose() { if (disabled) return; Keyboard.dismiss(); if (dirty) setDiscard(true); else onClose(); }
  return <Modal visible={visible} animationType="none" onRequestClose={requestClose} onShow={() => { setDiscard(false); if (heading.current) { if (Platform.OS === 'web') heading.current.focus(); else AccessibilityInfo.sendAccessibilityEvent(heading.current, 'focus'); } }} transparent>
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View accessibilityViewIsModal style={{ flex: 1, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
          <View style={[styles.row, { padding: 12, borderBottomWidth: 1, borderColor: theme.colors.border }]}>
            <View ref={heading} accessible focusable tabIndex={-1} accessibilityRole="header" style={styles.rowLabel}><Text style={styles.title}>{title}</Text></View>
            <Action icon="x" label="Cerrar" disabled={disabled} onPress={requestClose}>Cancelar</Action>
          </View>
          {discard ? <View style={[styles.content, { gap: 16 }]}>
            <Text accessibilityRole="alert" style={styles.title}>¿Descartar los cambios sin guardar?</Text>
            <Text style={styles.text}>Puedes seguir editando o cerrar sin guardar este borrador.</Text>
            <Action selected onPress={() => { setDiscard(false); focusControl(heading.current); }}>Seguir editando</Action>
            <Action danger onPress={() => { setDiscard(false); onClose(); }}>Descartar cambios</Action>
          </View> : <>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>{children}</ScrollView>
            {footer && <View style={{ padding: 12, gap: 8, borderTopWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface }}>{footer}</View>}
          </>}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}
export function Select({ label, value, options, onChange, disabled = false }: {
  label: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const opener = useRef<FocusTarget>(null);
  const { styles, theme } = useDesign();
  const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const choices = options.filter(option => normalize(option.label).includes(normalize(query.trim())));
  function close() { setOpen(false); setQuery(''); }
  return <View style={{ gap: 8 }}><Text style={styles.muted}>{label}</Text>
    <Action buttonRef={opener} label={label + ': ' + (options.find(option => option.value === value)?.label ?? 'Seleccionar')} icon="chevron-down" disabled={disabled} onPress={() => setOpen(true)}>
      {options.find(option => option.value === value)?.label ?? 'Seleccionar'}
    </Action>
    <Sheet visible={open} title={label} onClose={close} returnFocus={opener}>
      {options.length > 8 && <View style={{ gap: 8 }}><Text style={styles.text}>Buscar opción</Text><TextInput accessibilityLabel={'Buscar en ' + label} value={query} onChangeText={setQuery} style={styles.input} placeholder="Escribe parte del nombre" placeholderTextColor={theme.colors.muted} autoCorrect={false} /></View>}
      {choices.map(option => <Action key={option.value} selected={value === option.value} icon={value === option.value ? 'check' : undefined} onPress={() => { onChange(option.value); close(); }}>{option.label}</Action>)}
      {!choices.length && <Text style={styles.muted}>Sin coincidencias. Prueba otro texto.</Text>}
    </Sheet>
  </View>;
}
