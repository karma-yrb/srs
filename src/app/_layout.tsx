import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ProofStoreProvider } from '@/state/ProofStore';
import { colors } from '@/theme/colors';

export default function RootLayout() {
  return (
    <ProofStoreProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="preuves" options={{ headerShown: false }} />
        <Stack.Screen name="editer" options={{ headerShown: false }} />
        <Stack.Screen name="notes" options={{ headerShown: false }} />
      </Stack>
    </ProofStoreProvider>
  );
}
