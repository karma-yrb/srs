import { Stack } from 'expo-router';
import { colors } from '@/theme/colors';

export default function PreuvesLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    />
  );
}
