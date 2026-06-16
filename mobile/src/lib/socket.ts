import { io, type Socket } from 'socket.io-client';
import { WS_BASE_URL } from './config';
import { tokenStorage } from './tokenStorage';

/**
 * Connexion temps réel à la messagerie (namespace /ws).
 * Le JWT est passé dans le handshake ; le serveur ferme la socket si absent/invalide.
 */
export async function connectMessaging(): Promise<Socket> {
  const token = await tokenStorage.getAccess();
  return io(`${WS_BASE_URL}/ws`, {
    transports: ['websocket'],
    auth: { token },
    forceNew: true,
  });
}
