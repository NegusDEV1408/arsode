import type { NavigatorScreenParams } from '@react-navigation/native';

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
  Otp: { phone: string };
};

export type MainTabParamList = {
  Home: undefined;
  Discover: undefined;
  Publish: undefined;
  Messages: undefined;
  Profile: undefined;
};

export type RootStackParamList = {
  Main: NavigatorScreenParams<MainTabParamList>;
  ListingDetail: { id: string };
  Cart: undefined;
  Conversation: { conversationId: string; title?: string };
};
