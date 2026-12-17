import { Tabs, Link, usePathname } from 'expo-router';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { BrandWithVersion } from '@/components/BrandWithVersion';
import { NavIcon, type NavIconName } from '@/components/NavIcon';
import { useLayoutMode } from '@/hooks/useLayoutMode';
import { colors } from '@/theme/colors';

const NAV_ITEMS: {
  href: '/' | '/soins' | '/remboursements' | '/virements' | '/preuves';
  label: string;
  tabLabel: string;
  icon: NavIconName;
}[] = [
  { href: '/', label: 'Synthèse', tabLabel: 'Synthèse', icon: 'synthese' },
  {
    href: '/soins',
    label: '1 · Dépenses engagées',
    tabLabel: '1 Dépenses',
    icon: 'soins',
  },
  {
    href: '/remboursements',
    label: '2 · Remboursements annoncés',
    tabLabel: '2 Annoncés',
    icon: 'remboursements',
  },
  {
    href: '/virements',
    label: '3 · Virements reçus',
    tabLabel: '3 Virements',
    icon: 'banque',
  },
  { href: '/preuves', label: 'Preuves', tabLabel: 'Preuves', icon: 'preuves' },
];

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
        fontSize: 10,
        fontWeight: focused ? '700' : '500',
        color: focused ? colors.accent : colors.textMuted,
        textAlign: 'center',
      }}
      numberOfLines={1}
    >
      {label}
    </Text>
  );
}

function SideNav() {
  const pathname = usePathname();

  return (
    <View style={styles.sideNav}>
      <BrandWithVersion variant="side" />
      <Text style={styles.sideSubtitle}>Parcours</Text>
      {NAV_ITEMS.map((item) => {
        const focused =
          item.href === '/'
            ? pathname === '/' || pathname === ''
            : pathname === item.href || pathname.startsWith(`${item.href}/`);

        return (
          <Link key={item.href} href={item.href} asChild>
            <Pressable
              style={StyleSheet.flatten([
                styles.sideItem,
                focused && styles.sideItemFocused,
              ])}
            >
              <NavIcon name={item.icon} focused={focused} size="side" />
              <Text
                style={StyleSheet.flatten([
                  styles.sideItemLabel,
                  focused && styles.sideItemLabelFocused,
                ])}
              >
                {item.label}
              </Text>
            </Pressable>
          </Link>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  const { isWide } = useLayoutMode();
  const useSideNav = Platform.OS === 'web' && isWide;

  return (
    <View style={styles.root}>
      {useSideNav ? <SideNav /> : null}
      <View style={styles.main}>
        <Tabs
          screenOptions={{
            headerShown: false,
            tabBarActiveTintColor: colors.accent,
            tabBarInactiveTintColor: colors.textMuted,
            tabBarStyle: useSideNav
              ? { display: 'none' }
              : {
                  backgroundColor: colors.surface,
                  borderTopColor: colors.border,
                  height: Platform.OS === 'web' ? 64 : undefined,
                  paddingTop: 4,
                },
            sceneStyle: {
              backgroundColor: colors.background,
            },
          }}
        >
          <Tabs.Screen
            name="index"
            options={{
              title: 'Synthèse',
              tabBarIcon: ({ focused }) => (
                <NavIcon name="synthese" focused={focused} />
              ),
              tabBarLabel: ({ focused }) => (
                <TabLabel label="Synthèse" focused={focused} />
              ),
            }}
          />
          <Tabs.Screen
            name="soins"
            options={{
              title: '1 · Dépenses engagées',
              tabBarIcon: ({ focused }) => (
                <NavIcon name="soins" focused={focused} />
              ),
              tabBarLabel: ({ focused }) => (
                <TabLabel label="1 Dépenses" focused={focused} />
              ),
            }}
          />
          <Tabs.Screen
            name="remboursements"
            options={{
              title: '2 · Remboursements annoncés',
              tabBarIcon: ({ focused }) => (
                <NavIcon name="remboursements" focused={focused} />
              ),
              tabBarLabel: ({ focused }) => (
                <TabLabel label="2 Annoncés" focused={focused} />
              ),
            }}
          />
          <Tabs.Screen
            name="virements"
            options={{
              title: '3 · Virements reçus',
              tabBarIcon: ({ focused }) => (
                <NavIcon name="banque" focused={focused} />
              ),
              tabBarLabel: ({ focused }) => (
                <TabLabel label="3 Virements" focused={focused} />
              ),
            }}
          />
          <Tabs.Screen
            name="preuves"
            options={{
              title: 'Preuves',
              tabBarIcon: ({ focused }) => (
                <NavIcon name="preuves" focused={focused} />
              ),
              tabBarLabel: ({ focused }) => (
                <TabLabel label="Preuves" focused={focused} />
              ),
            }}
          />
        </Tabs>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: colors.background,
  },
  main: {
    flex: 1,
    minWidth: 0,
  },
  sideNav: {
    width: 240,
    backgroundColor: colors.surface,
    borderRightWidth: 1,
    borderRightColor: colors.border,
    paddingTop: 28,
    paddingHorizontal: 16,
    gap: 6,
  },
  sideSubtitle: {
    fontSize: 13,
    color: colors.textMuted,
    marginBottom: 18,
  },
  sideItem: {
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sideItemFocused: {
    backgroundColor: colors.accentSoft,
  },
  sideItemLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  sideItemLabelFocused: {
    color: colors.accent,
  },
});
