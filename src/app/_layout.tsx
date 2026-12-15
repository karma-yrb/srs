import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider } from '@/state/AuthStore';
import { ConfirmDialogProvider } from '@/state/ConfirmDialog';
import { ProofStoreProvider } from '@/state/ProofStore';
import { colors } from '@/theme/colors';

export default function RootLayout() {
  return (
    <AuthProvider>
      <ProofStoreProvider>
        <ConfirmDialogProvider>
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
            <Stack.Screen name="profils" options={{ headerShown: false }} />
            <Stack.Screen name="notes" options={{ headerShown: false }} />
          </Stack>
        </ConfirmDialogProvider>
      </ProofStoreProvider>
    </AuthProvider>
  );
}
