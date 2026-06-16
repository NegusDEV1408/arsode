import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { AuthNavigator } from './AuthNavigator';
import { ListingDetailScreen } from '@/features/listings/ListingDetailScreen';
import { CartScreen } from '@/features/orders/CartScreen';
import { ConversationScreen } from '@/features/messaging/ConversationScreen';
import { useAuth } from '@/store/auth.store';
import { colors } from '@/theme';
import { TabNavigator } from './TabNavigator';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  const { t } = useTranslation();
  const status = useAuth((s) => s.status);
  const hydrate = useAuth((s) => s.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  if (status === 'loading') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgLight }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <NavigationContainer>
      {status === 'authenticated' ? (
        <Stack.Navigator screenOptions={{ headerTintColor: colors.primary }}>
          <Stack.Screen name="Main" component={TabNavigator} options={{ headerShown: false }} />
          <Stack.Screen name="ListingDetail" component={ListingDetailScreen} options={{ title: '', headerBackTitle: '' }} />
          <Stack.Screen name="Cart" component={CartScreen} options={{ title: t('cart.title') }} />
          <Stack.Screen
            name="Conversation"
            component={ConversationScreen}
            options={({ route }) => ({ title: route.params.title ?? 'Discussion' })}
          />
        </Stack.Navigator>
      ) : (
        <AuthNavigator />
      )}
    </NavigationContainer>
  );
}
