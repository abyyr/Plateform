import { AccessToken, RoomServiceClient, WebhookReceiver } from 'livekit-server-sdk';
import { AppError } from '../../common/errors/AppError.js';
import { env } from '../../config/env.js';

export interface JoinTokenInput {
  roomName: string;
  /** Identité = id de l'utilisateur authentifié (jamais fournie par le client). */
  identity: string;
  displayName: string;
  isHost: boolean;
  ttlSeconds: number;
    /** Attributs lus par l'agent d'analyse (role, emotion_consent). */

  attributes?: Record<string, string>;
}

export type ProviderWebhookEvent =
  | { type: 'participant_joined'; roomName: string; identity: string }
  | { type: 'participant_left'; roomName: string; identity: string }
  | { type: 'room_finished'; roomName: string }
  | { type: 'recording_ready'; roomName: string; recordingUrl: string }
  | { type: 'ignored' };

/** Contrat minimal d'un fournisseur de visioconférence : changer de fournisseur = écrire un autre adaptateur. */
export interface VideoProvider {
  /** URL publique du serveur média, renvoyée au client avec le jeton. */
  readonly serverUrl: string;
  createRoom(input: { roomName: string; maxParticipants: number }): Promise<void>;
  generateJoinToken(input: JoinTokenInput): Promise<string>;
  endRoom(roomName: string): Promise<void>;
  /** Vérifie la signature du webhook et normalise l'événement. Lève une AppError 401 si la signature est invalide. */
  parseWebhook(rawBody: string, authorization: string | undefined): Promise<ProviderWebhookEvent>;
}

/** Fournisseur utilisé quand les variables d'environnement ne sont pas renseignées. */
export class UnconfiguredVideoProvider implements VideoProvider {
  readonly serverUrl = '';
  private fail(): never {
    throw new AppError(503, 'VIDEO_PROVIDER_NOT_CONFIGURED', 'Le fournisseur de visioconference nest pas configure');
  }
  createRoom(): Promise<void> {
    return this.fail();
  }
  generateJoinToken(): Promise<string> {
    return this.fail();
  }
  endRoom(): Promise<void> {
    return this.fail();
  }
  parseWebhook(): Promise<ProviderWebhookEvent> {
    return this.fail();
  }
}

/** Adaptateur LiveKit (cloud ou auto-hébergé). */
export class LiveKitVideoProvider implements VideoProvider {
  private readonly rooms: RoomServiceClient;
  private readonly receiver: WebhookReceiver;

  constructor(
    readonly serverUrl: string,
    private readonly apiKey: string,
    private readonly apiSecret: string,
  ) {
    const httpUrl = serverUrl.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:');
    this.rooms = new RoomServiceClient(httpUrl, apiKey, apiSecret);
    this.receiver = new WebhookReceiver(apiKey, apiSecret);
  }

  async createRoom(input: { roomName: string; maxParticipants: number }): Promise<void> {
    await this.rooms.createRoom({ name: input.roomName, maxParticipants: input.maxParticipants + 2, emptyTimeout: 600 });
  }

 async generateJoinToken(input: JoinTokenInput): Promise<string> {
  const token = new AccessToken(this.apiKey, this.apiSecret, {
    identity: input.identity,
    name: input.displayName,
    ttl: input.ttlSeconds,
    ...(input.attributes ? { attributes: input.attributes } : {}),
  });
  token.addGrant({
    room: input.roomName,
    roomJoin: true,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
    canUpdateOwnMetadata: true,
    roomAdmin: input.isHost,
  });
  return token.toJwt();
}

  async endRoom(roomName: string): Promise<void> {
    await this.rooms.deleteRoom(roomName);
  }

  async parseWebhook(rawBody: string, authorization: string | undefined): Promise<ProviderWebhookEvent> {
    let event: Awaited<ReturnType<WebhookReceiver['receive']>>;
    try {
      event = await this.receiver.receive(rawBody, authorization);
    } catch {
      throw new AppError(401, 'UNAUTHORIZED', 'Signature de webhook invalide');
    }
    const roomName = event.room?.name ?? '';
    const identity = event.participant?.identity ?? '';
    switch (event.event) {
      case 'participant_joined':
        return roomName && identity ? { type: 'participant_joined', roomName, identity } : { type: 'ignored' };
      case 'participant_left':
        return roomName && identity ? { type: 'participant_left', roomName, identity } : { type: 'ignored' };
      case 'room_finished':
        return roomName ? { type: 'room_finished', roomName } : { type: 'ignored' };
      case 'egress_ended': {
        const location = event.egressInfo?.fileResults.at(0)?.location;
        const room = event.egressInfo?.roomName ?? roomName;
        return location && room ? { type: 'recording_ready', roomName: room, recordingUrl: location } : { type: 'ignored' };
      }
      default:
        return { type: 'ignored' };
    }
  }
}

export function createVideoProviderFromEnv(): VideoProvider {
  if (env.LIVEKIT_URL && env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET) {
    return new LiveKitVideoProvider(env.LIVEKIT_URL, env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);
  }
  return new UnconfiguredVideoProvider();
}
