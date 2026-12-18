import type { ViewStyle } from 'react-native';
import { colors, PASTEL_BACKGROUND_IMAGE } from '@/theme/colors';

/** Style de fond pastel partagé (écrans, layouts, racine). */
export const pastelBackgroundStyle: ViewStyle = {
  backgroundColor: colors.background,
  backgroundImage: PASTEL_BACKGROUND_IMAGE,
};
