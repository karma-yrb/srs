import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { PwaUpdateBanner } from '@/components/ui/PwaUpdateBanner';
import { AuthProvider } from '@/state/AuthStore';
import { ConfirmDialogProvider } from '@/state/ConfirmDialog';
import { ProofStoreProvider } from '@/state/ProofStore';
import { pastelBackgroundStyle } from '@/theme/pastelBackground';

export default function RootLayout() {
  return (
    <AuthProvider>
      <ProofStoreProvider>
        <ConfirmDialogProvider>
          <StatusBar style="dark" />
          <View style={[{ flex: 1 }, pastelBackgroundStyle]}>
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: 'transparent' },
              }}
            >
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="preuves" options={{ headerShown: false }} />
              <Stack.Screen name="editer" options={{ headerShown: false }} />
              <Stack.Screen name="profils" options={{ headerShown: false }} />
              <Stack.Screen name="notes" options={{ headerShown: false }} />
            </Stack>
            <PwaUpdateBanner />
          </View>
        </ConfirmDialogProvider>
      </ProofStoreProvider>
    </AuthProvider>
  );
}
