import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { HomeScreen } from '@/features/listings/HomeScreen';
import { PublishScreen } from '@/features/listings/PublishScreen';
import { MessagesScreen } from '@/features/messaging/MessagesScreen';
import { Placeholder } from '@/features/misc/Placeholder';
import { colors, fonts, fontSizes } from '@/theme';
import type { MainTabParamList } from './types';

const Tab = createBottomTabNavigator<MainTabParamList>();

const ICONS: Record<keyof MainTabParamList, keyof typeof Ionicons.glyphMap> = {
  Home: 'home',
  Discover: 'compass',
  Publish: 'add-circle',
  Messages: 'chatbubbles',
  Profile: 'person',
};

export function TabNavigator() {
  const { t } = useTranslation();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarLabelStyle: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.xs },
        tabBarIcon: ({ color, size, focused }) => {
          const name = ICONS[route.name];
          // L'onglet « Publier » est mis en avant (bouton d'action).
          if (route.name === 'Publish') {
            return <Ionicons name={name} size={size + 14} color={colors.secondary} />;
          }
          return (
            <Ionicons name={focused ? name : (`${name}-outline` as keyof typeof Ionicons.glyphMap)} size={size} color={color} />
          );
        },
      })}
    >
      <Tab.Screen name="Home" component={HomeScreen} options={{ title: t('tabs.home') }} />
      <Tab.Screen name="Discover" options={{ title: t('tabs.discover') }}>
        {() => <Placeholder titleKey="tabs.discover" icon="compass-outline" />}
      </Tab.Screen>
      <Tab.Screen name="Publish" component={PublishScreen} options={{ title: t('tabs.publish') }} />
      <Tab.Screen name="Messages" component={MessagesScreen} options={{ title: t('tabs.messages') }} />
      <Tab.Screen name="Profile" options={{ title: t('tabs.profile') }}>
        {() => <Placeholder titleKey="tabs.profile" icon="person-outline" />}
      </Tab.Screen>
    </Tab.Navigator>
  );
}
