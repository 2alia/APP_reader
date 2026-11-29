import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    UthmaniHafs: require('@/assets/fonts/AmiriQuran-Regular.ttf'),
    IndoPak: require('@/assets/fonts/Noorehuda.ttf'),
    Ionicons: require('../../assets/fonts/Ionicons.ttf'),
    ionicons: require('../../assets/fonts/Ionicons.ttf'),
  });

  useEffect(() => {
    ScreenOrientation.lockAsync(
      ScreenOrientation.OrientationLock.PORTRAIT_UP
    ).catch(() => {});
  }, []);

  useEffect(() => {
    if (
      Platform.OS === 'web' &&
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator
    ) {
      navigator.serviceWorker
        .register('/APP_reader/sw.js', { scope: '/APP_reader/' })
        .then((reg) => reg?.update().catch(() => {}))
        .catch(() => {});

      const handleVisibilityChange = () => {
        if (
          typeof document !== 'undefined' &&
          document.visibilityState === 'visible'
        ) {
          navigator.serviceWorker
            .getRegistration()
            .then((reg) => reg?.update().catch(() => {}))
            .catch(() => {});
        }
      };

      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => {
          document.removeEventListener(
            'visibilitychange',
            handleVisibilityChange
          );
        };
      }
    }
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="surah/[id]" />
        </Stack>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
