import { Tabs } from 'expo-router';
import { Text, View, useWindowDimensions } from 'react-native';
import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName, useDesign } from '@/features/habits/ui';

export default function MainTabs() {
  const { theme } = useDesign();
  const { fontScale } = useWindowDimensions();
  const [labelHeights, setLabelHeights] = useState<Record<string, number>>({});
  const labelHeight = Math.max(16 * fontScale, ...Object.values(labelHeights));
  const insets = useSafeAreaInsets();
  return (<Tabs screenOptions={{
      headerShown: false, animation: 'none',
      sceneStyle: { backgroundColor: theme.colors.background },
      tabBarActiveTintColor: theme.colors.primary, tabBarInactiveTintColor: theme.colors.muted,
      tabBarAllowFontScaling: true, tabBarHideOnKeyboard: true, tabBarLabelPosition: 'below-icon',
      // The default icon slot clips our 20px glyph plus 24px horizontal padding on Android.
      tabBarIconStyle: { width: 48, height: 32 },
      tabBarStyle: { backgroundColor: theme.colors.surface, borderTopColor: theme.colors.border, height: Math.max(72, 48 + labelHeight) + insets.bottom, paddingTop: 8, paddingBottom: Math.max(6, insets.bottom) },
      tabBarLabel: ({ children, color }) => <Text onLayout={event => { const height = Math.ceil(event.nativeEvent.layout.height); setLabelHeights(previous => previous[children] === height ? previous : { ...previous, [children]: height }); }} style={{ color, fontSize: 12, fontWeight: '600', marginTop: 4, textAlign: 'center', width: '100%', maxWidth: '100%', flexShrink: 0 }}>{children}</Text>,
      tabBarItemStyle: { minHeight: 48, paddingHorizontal: 0, borderRadius: theme.radii.card, marginHorizontal: 2 },
    }}>
      <Tabs.Screen name="index" options={{ title: 'Hoy', tabBarAccessibilityLabel: 'Hoy, hábitos del día', tabBarIcon: ({ color, focused }) => <NavigationIcon name="check-circle" color={typeof color === 'string' ? color : undefined} focused={focused} /> }} />
      <Tabs.Screen name="history" options={{ title: 'Historial', tabBarAccessibilityLabel: 'Historial', tabBarIcon: ({ color, focused }) => <NavigationIcon name="calendar" color={typeof color === 'string' ? color : undefined} focused={focused} /> }} />
      <Tabs.Screen name="statistics" options={{ title: 'Estadísticas', tabBarAccessibilityLabel: 'Estadísticas', tabBarIcon: ({ color, focused }) => <NavigationIcon name="bar-chart-2" color={typeof color === 'string' ? color : undefined} focused={focused} /> }} />
      <Tabs.Screen name="manage" options={{ title: 'Gestión', tabBarAccessibilityLabel: 'Gestión', tabBarIcon: ({ color, focused }) => <NavigationIcon name="sliders" color={typeof color === 'string' ? color : undefined} focused={focused} /> }} />
    </Tabs>);
}

function NavigationIcon({ name, color, focused }: { name: IconName; color?: string; focused: boolean }) {
  const { theme } = useDesign();
  return <View style={{ backgroundColor: focused ? theme.colors.tint : 'transparent', paddingHorizontal: 12, paddingVertical: 4, borderRadius: theme.radii.pill }}><Icon name={name} color={color} /></View>;
}
