import * as SecureStore from 'expo-secure-store';

const ACCESS = 'arsode.accessToken';
const REFRESH = 'arsode.refreshToken';

/** Tokens stockés dans le Keychain/Keystore (chiffré par l'OS), pas en clair. */
export const tokenStorage = {
  getAccess: () => SecureStore.getItemAsync(ACCESS),
  getRefresh: () => SecureStore.getItemAsync(REFRESH),
  async set(accessToken: string, refreshToken: string): Promise<void> {
    await SecureStore.setItemAsync(ACCESS, accessToken);
    await SecureStore.setItemAsync(REFRESH, refreshToken);
  },
  async clear(): Promise<void> {
    await SecureStore.deleteItemAsync(ACCESS);
    await SecureStore.deleteItemAsync(REFRESH);
  },
};
