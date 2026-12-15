import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { colors } from '@/theme/colors';

function TabLabel({
  label,
  focused,
}: {
  label: string;
  focused: boolean;
}) {
  return (
    <Text
      style={{
        fontSize: 11,
        fontWeight: focused ? '700' : '500',
        color: focused ? colors.accent : colors.textMuted,
      }}
    >
      {label}
    </Text>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Synthèse',
          tabBarLabel: ({ focused }) => (
            <TabLabel label="Synthèse" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="soins"
        options={{
          title: 'Soins',
          tabBarLabel: ({ focused }) => (
            <TabLabel label="Soins" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="remboursements"
        options={{
          title: 'Remboursements',
          tabBarLabel: ({ focused }) => (
            <TabLabel label="Rembours." focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="virements"
        options={{
          title: 'Virements',
          tabBarLabel: ({ focused }) => (
            <TabLabel label="Banque" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="preuves"
        options={{
          title: 'Preuves',
          tabBarLabel: ({ focused }) => (
            <TabLabel label="Preuves" focused={focused} />
          ),
        }}
      />
    </Tabs>
  );
}
