import { Tabs, Link, usePathname } from 'expo-router';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { BrandWithVersion } from '@/components/ui/BrandWithVersion';
import { NavIcon, type NavIconName } from '@/components/ui/NavIcon';
import { useLayoutMode } from '@/hooks/useLayoutMode';
import { colors } from '@/theme/colors';
import { pastelBackgroundStyle } from '@/theme/pastelBackground';

const NAV_ITEMS: {
  href: '/' | '/soins' | '/remboursements' | '/virements' | '/preuves';
  label: string;
  tabLabel: string;
  icon: NavIconName;
  tint: string;
  soft: string;
}[] = [
  {
    href: '/',
    label: 'Synthèse',
    tabLabel: 'Synthèse',
    icon: 'synthese',
    tint: colors.iconSynthese,
    soft: colors.iconSyntheseSoft,
  },
  {
    href: '/soins',
    label: '1 · Dépenses engagées',
    tabLabel: '1 Dépenses',
    icon: 'soins',
    tint: colors.iconSoins,
    soft: colors.iconSoinsSoft,
  },
  {
    href: '/remboursements',
    label: '2 · Remboursements annoncés',
    tabLabel: '2 Annoncés',
    icon: 'remboursements',
    tint: colors.iconRemboursements,
    soft: colors.iconRemboursementsSoft,
  },
  {
    href: '/virements',
    label: '3 · Virements reçus',
    tabLabel: '3 Virements',
    icon: 'banque',
    tint: colors.iconBanque,
    soft: colors.iconBanqueSoft,
  },
  {
    href: '/preuves',
    label: 'Preuves',
    tabLabel: 'Preuves',
    icon: 'preuves',
    tint: colors.iconPreuves,
    soft: colors.iconPreuvesSoft,
  },
];

function TabLabel({
  label,
  focused,
  tint,
}: {
  label: string;
  focused: boolean;
  tint: string;
}) {
  return (
    <Text
      style={{
        fontSize: 10,
        fontWeight: focused ? '700' : '500',
        color: focused ? tint : colors.textMuted,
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
                focused && {
                  backgroundColor: item.soft,
                },
              ])}
            >
              <NavIcon name={item.icon} focused={focused} size="side" />
              <Text
                style={StyleSheet.flatten([
                  styles.sideItemLabel,
                  focused && { color: item.tint },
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
              backgroundColor: 'transparent',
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
                <TabLabel
                  label="Synthèse"
                  focused={focused}
                  tint={colors.iconSynthese}
                />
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
                <TabLabel
                  label="1 Dépenses"
                  focused={focused}
                  tint={colors.iconSoins}
                />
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
                <TabLabel
                  label="2 Annoncés"
                  focused={focused}
                  tint={colors.iconRemboursements}
                />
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
                <TabLabel
                  label="3 Virements"
                  focused={focused}
                  tint={colors.iconBanque}
                />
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
                <TabLabel
                  label="Preuves"
                  focused={focused}
                  tint={colors.iconPreuves}
                />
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
    ...pastelBackgroundStyle,
  },
  main: {
    flex: 1,
    minWidth: 0,
  },
  sideNav: {
    width: 240,
    backgroundColor: 'rgba(255, 252, 250, 0.82)',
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
  sideItemLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
});
