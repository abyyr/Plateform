import type { Server as HttpServer } from 'node:http';
import jwt from 'jsonwebtoken';
import { Server, type Socket } from 'socket.io';
import { env } from '../config/env.js';
import { prisma } from './prisma.js';
import { appEvents } from './events.js';
import { forumService } from '../modules/messaging/forum.service.js';
import type { MessagingActor } from '../modules/messaging/messaging.service.js';

interface SocketUser {
  id: string;
  role: MessagingActor['role'];
}

interface RoomRequest {
  type: 'conversation' | 'forum';
  id: string;
}

interface ClientToServerEvents {
  'room:join': (
    input: unknown,
    acknowledge: (result: { joined?: boolean; error?: string }) => void,
  ) => void;
  'room:leave': (input: unknown) => void;
}

interface ServerToClientEvents {
  'message:new': (message: unknown) => void;
  'notification:new': (notification: unknown) => void;
  'session:started': (session: unknown) => void;
  'review:moderated': (event: unknown) => void;
  'submission:corrected': (event: unknown) => void;
}

interface InterServerEvents {
  [event: string]: (...args: never[]) => void;
}

interface SocketData {
  user?: SocketUser;
}

type RealtimeServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;
type RealtimeSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

interface MessageCreatedEvent {
  room: string;
  message: unknown;
}

interface NotificationCreatedEvent {
  userId: string;
  id: string;
  title: string;
  message: string;
  type: string;
  readAt: Date | null;
  targetUrl: string | null;
  createdAt: Date;
}

interface SessionStartedEvent {
  participantIds?: string[];
  session?: unknown;
}

interface StudentEvent {
  studentId: string;
}

class SocketAuthenticationError extends Error {}

export function attachRealtime(httpServer: HttpServer): RealtimeServer {
  const io: RealtimeServer = new Server(httpServer, {
    cors: {
      origin: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
      credentials: true,
    },
  });

  io.use((socket, next) => {
    void authenticateSocket(socket)
      .then(() => {
        next();
      })
      .catch((error: unknown) => {
        if (!(error instanceof SocketAuthenticationError)) {
          console.error('Socket authentication lookup failed', error);
          next(new Error('Authentification temporairement indisponible'));
          return;
        }
        next(error);
      });
  });

  io.on('connection', (socket) => {
    const actor = socketUser(socket);
    void joinInitialRooms(socket, actor).catch((error: unknown) => {
      console.error('Unable to join authorized realtime rooms', error);
      socket.disconnect(true);
    });

    socket.on('room:join', (input, acknowledge) => {
      void joinRequestedRoom(socket, input)
        .then(() => {
          acknowledge({ joined: true });
        })
        .catch((error: unknown) => {
          acknowledge({
            error: error instanceof Error ? error.message : 'Acces au canal refuse',
          });
        });
    });

    socket.on('room:leave', (input) => {
      if (!isRoomRequest(input)) return;
      void socket.leave(roomName(input));
    });
  });

  const onMessage = (event: MessageCreatedEvent): void => {
    io.to(event.room).emit('message:new', event.message);
  };
  const onNotification = (notification: NotificationCreatedEvent): void => {
    io.to(`user:${notification.userId}`).emit('notification:new', {
      ...notification,
      read: notification.readAt !== null,
    });
  };
  const onSessionStarted = (event: SessionStartedEvent): void => {
    for (const userId of event.participantIds ?? []) {
      io.to(`user:${userId}`).emit('session:started', event.session ?? event);
    }
  };
  const onReviewModerated = (event: StudentEvent): void => {
    io.to(`user:${event.studentId}`).emit('review:moderated', event);
  };
  const onSubmissionCorrected = (event: StudentEvent): void => {
    io.to(`user:${event.studentId}`).emit('submission:corrected', event);
  };

  appEvents.on('message.created', onMessage);
  appEvents.on('notification.created', onNotification);
  appEvents.on('session.started', onSessionStarted);
  appEvents.on('review.moderated', onReviewModerated);
  appEvents.on('submission.corrected', onSubmissionCorrected);

  const cleanup = (): void => {
    appEvents.off('message.created', onMessage);
    appEvents.off('notification.created', onNotification);
    appEvents.off('session.started', onSessionStarted);
    appEvents.off('review.moderated', onReviewModerated);
    appEvents.off('submission.corrected', onSubmissionCorrected);
  };
  httpServer.once('close', cleanup);

  return io;
}

async function authenticateSocket(socket: RealtimeSocket): Promise<void> {
  const auth = socket.handshake.auth as Record<string, unknown>;
  const rawToken = auth.token;
  const authorization = socket.handshake.headers.authorization;
  const token =
    typeof rawToken === 'string'
      ? rawToken
      : authorization?.startsWith('Bearer ')
        ? authorization.slice('Bearer '.length).trim()
        : '';
  if (!token) throw new SocketAuthenticationError('Token access requis');

  let payload: string | jwt.JwtPayload;
  try {
    payload = jwt.verify(token, env.JWT_ACCESS_SECRET);
  } catch {
    throw new SocketAuthenticationError('Token access invalide ou expire');
  }
  if (typeof payload === 'string' || payload.type !== 'access' || typeof payload.sub !== 'string') {
    throw new SocketAuthenticationError('Token access invalide');
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, role: true, status: true },
  });
  if (!user || user.status !== 'active') {
    throw new SocketAuthenticationError('Utilisateur non autorise');
  }
  socket.data.user = { id: user.id, role: user.role };
}

function socketUser(socket: RealtimeSocket): SocketUser {
  if (!socket.data.user) throw new SocketAuthenticationError('Socket non authentifie');
  return socket.data.user;
}

async function joinInitialRooms(socket: RealtimeSocket, actor: SocketUser): Promise<void> {
  await socket.join(`user:${actor.id}`);
  const [conversations, channels] = await Promise.all([
    prisma.conversation.findMany({
      where: actor.role === 'admin' ? {} : { participants: { some: { userId: actor.id } } },
      select: { id: true },
    }),
    prisma.forumChannel.findMany({
      where:
        actor.role === 'admin'
          ? {}
          : {
              OR: [
                { participants: { some: { userId: actor.id } } },
                { type: 'course', course: { trainerId: actor.id } },
                {
                  type: 'course',
                  course: {
                    enrollments: {
                      some: {
                        studentId: actor.id,
                        status: { in: ['active', 'completed', 'validated'] },
                      },
                    },
                  },
                },
              ],
            },
      select: { id: true },
    }),
  ]);
  await Promise.all([
    socket.join(conversations.map((conversation) => `conversation:${conversation.id}`)),
    socket.join(channels.map((channel) => `forum:${channel.id}`)),
  ]);
}

async function joinRequestedRoom(socket: RealtimeSocket, input: unknown): Promise<void> {
  if (!isRoomRequest(input)) throw new Error('Demande de canal invalide');
  const actor = socketUser(socket);
  if (input.type === 'conversation') {
    const conversation = await prisma.conversation.findUnique({
      where: { id: input.id },
      include: { participants: { select: { userId: true } } },
    });
    if (!conversation) throw new Error('Conversation introuvable');
    if (
      actor.role !== 'admin' &&
      !conversation.participants.some((participant) => participant.userId === actor.id)
    ) {
      throw new Error('Vous ne participez pas a cette conversation');
    }
  } else {
    await forumService.requireChannelAccess(actor, input.id);
  }
  await socket.join(roomName(input));
}

function isRoomRequest(input: unknown): input is RoomRequest {
  if (!input || typeof input !== 'object') return false;
  const request = input as Partial<RoomRequest>;
  return (
    (request.type === 'conversation' || request.type === 'forum') &&
    typeof request.id === 'string' &&
    request.id.length > 0
  );
}

function roomName(request: RoomRequest): string {
  return `${request.type === 'conversation' ? 'conversation' : 'forum'}:${request.id}`;
}
