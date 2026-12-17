import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors } from '@/theme/colors';

export type NavIconName =
  | 'synthese'
  | 'soins'
  | 'remboursements'
  | 'banque'
  | 'preuves';

export type NavIconTheme = {
  glyph: React.ComponentProps<typeof Ionicons>['name'];
  tint: string;
  soft: string;
};

/** Thème icône / illumination pastel (partagé menu + interrupteur parcours). */
export const NAV_ICON_THEME: Record<NavIconName, NavIconTheme> = {
  synthese: {
    glyph: 'pie-chart',
    tint: colors.iconSynthese,
    soft: '#D8F3EF',
  },
  soins: {
    glyph: 'medkit',
    tint: colors.iconSoins,
    soft: '#E3EDFF',
  },
  remboursements: {
    glyph: 'wallet',
    tint: colors.iconRemboursements,
    soft: '#EAE6FF',
  },
  banque: {
    glyph: 'card',
    tint: colors.iconBanque,
    soft: '#FFF1D6',
  },
  preuves: {
    glyph: 'images',
    tint: colors.iconPreuves,
    soft: '#FFE4DC',
  },
};

const ICON_MAP = NAV_ICON_THEME;

type NavIconProps = {
  name: NavIconName;
  focused?: boolean;
  size?: 'tab' | 'side';
  /** Fond de pastille forcé (ex. blanc sur fond soft parent). */
  badgeBackground?: string;
};

/** Icône de nav colorée (pastel) — plus vivante qu’un gris plat. */
export function NavIcon({
  name,
  focused = false,
  size = 'tab',
  badgeBackground,
}: NavIconProps) {
  const config = ICON_MAP[name];
  const iconSize = size === 'side' ? 18 : 20;
  const box = size === 'side' ? 30 : 28;

  return (
    <View
      style={[
        styles.box,
        {
          width: box,
          height: box,
          borderRadius: size === 'side' ? 9 : 8,
          backgroundColor:
            badgeBackground ??
            (focused ? config.soft : `${config.soft}99`),
        },
      ]}
    >
      <Ionicons
        name={config.glyph}
        size={iconSize}
        color={focused ? config.tint : `${config.tint}CC`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
