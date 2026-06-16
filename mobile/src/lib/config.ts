import Constants from 'expo-constants';

const extra = (Constants.expoConfig?.extra ?? {}) as {
  apiBaseUrl?: string;
  wsBaseUrl?: string;
};

/**
 * URL de l'API. Sur émulateur Android, remplacer localhost par 10.0.2.2 ;
 * sur appareil physique, l'IP locale de la machine.
 */
export const API_BASE_URL = extra.apiBaseUrl ?? 'http://localhost:3000/api/v1';
export const WS_BASE_URL = extra.wsBaseUrl ?? 'http://localhost:3000';
