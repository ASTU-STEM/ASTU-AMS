import { Server as SocketIOServer, Socket } from 'socket.io';
import { Server as HttpServer } from 'http';
import { Logger } from '../../core/utils/logger.utils';
import { verifyAccessToken } from '../../core/utils/jwt.utils';
import {
  isTokenJtiRevoked,
  getUserRevokedBefore,
} from '../../core/utils/security.utils';

function buildAllowedSocketOrigins(): Set<string> {
  const isProd = process.env.NODE_ENV === 'production';
  return new Set([
    ...(process.env.FRONTEND_URL || '')
      .split(',')
      .map((u) => u.trim().replace(/\/+$/, ''))
      .filter(Boolean),
    ...(process.env.CORS_ORIGIN || '')
      .split(',')
      .map((u) => u.trim().replace(/\/+$/, ''))
      .filter(Boolean),
    'https://astualumni.getastuye.com',
    'https://astu-ams.vercel.app',
    ...(isProd ? [] : ['http://localhost:5173', 'http://localhost:5174']),
  ]);
}

export function isSocketOriginAllowed(origin?: string): boolean {
  if (!origin) return true;
  const normalized = origin.replace(/\/+$/, '');
  const allowed = buildAllowedSocketOrigins();
  if (allowed.has(normalized)) return true;
  if (/^https:\/\/astu-ams(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(normalized)) return true;
  return false;
}

export class SocketServer {
  private static io: SocketIOServer;
  private static connectedUsers = new Map<string, string>(); // userId -> socketId

  public static initialize(httpServer: HttpServer) {
    this.io = new SocketIOServer(httpServer, {
      cors: {
        origin: (origin, callback) => {
          if (isSocketOriginAllowed(origin)) return callback(null, true);
          return callback(new Error('Origin not allowed by WebSocket CORS policy'));
        },
        methods: ['GET', 'POST'],
        credentials: true,
      },
    });

    // Enforce JWT authentication during WebSocket handshake
    this.io.use((socket, next) => {
      try {
        const authToken = socket.handshake.auth?.token;
        const headerAuth = socket.handshake.headers?.authorization;
        const raw =
          typeof authToken === 'string' && authToken.trim()
            ? authToken.replace(/^Bearer\s+/i, '').trim()
            : typeof headerAuth === 'string' && headerAuth.startsWith('Bearer ')
              ? headerAuth.slice(7).trim()
              : '';

        if (!raw) {
          return next(new Error('Unauthorized: Authentication token required'));
        }

        const decoded = verifyAccessToken(raw);
        if (isTokenJtiRevoked(decoded.jti)) {
          return next(new Error('Unauthorized: Token revoked'));
        }
        const revokedBefore = getUserRevokedBefore(decoded.userId, decoded.email);
        if (revokedBefore > 0 && (decoded.iat || 0) <= revokedBefore) {
          return next(new Error('Unauthorized: Session revoked'));
        }

        socket.data.userId = decoded.userId;
        socket.data.role = decoded.role;
        socket.data.email = decoded.email;
        return next();
      } catch {
        return next(new Error('Unauthorized: Invalid or expired token'));
      }
    });

    this.io.on('connection', (socket: Socket) => {
      const authenticatedUserId: string = socket.data.userId;
      Logger.info(`Client connected: ${socket.id} (user: ${authenticatedUserId})`);

      // Automatically bind socket to the authenticated user's own room
      this.connectedUsers.set(authenticatedUserId, socket.id);
      socket.join(authenticatedUserId);
      socket.emit('online-users', Array.from(this.connectedUsers.keys()));
      socket.broadcast.emit('user-status-changed', { userId: authenticatedUserId, online: true });

      // Backward-compatible register handler ignores spoofed userIds and re-confirms only authenticated user
      socket.on('register', () => {
        this.connectedUsers.set(authenticatedUserId, socket.id);
        socket.join(authenticatedUserId);
        socket.emit('online-users', Array.from(this.connectedUsers.keys()));
        socket.broadcast.emit('user-status-changed', { userId: authenticatedUserId, online: true });
      });

      // WebRTC Real-Time Voice & Video Signaling Handlers (authenticated caller identity enforced)
      socket.on('call-user', (data: { targetUserId: string; callerId?: string; callerName?: string; offer: any; callType?: 'voice' | 'video' }) => {
        if (!data?.targetUserId) return;
        Logger.info(`${data.callType || 'voice'} call initiated from ${authenticatedUserId} to ${data.targetUserId}`);
        this.io.to(data.targetUserId).emit('incoming-call', {
          callerId: authenticatedUserId,
          callerName: String(data.callerName || socket.data.email || 'ASTU User').slice(0, 80),
          offer: data.offer,
          callType: data.callType || 'voice',
        });
      });

      socket.on('answer-call', (data: { targetUserId: string; answer: any }) => {
        if (!data?.targetUserId) return;
        this.io.to(data.targetUserId).emit('call-answered', { answer: data.answer, responderId: authenticatedUserId });
      });

      socket.on('ice-candidate', (data: { targetUserId: string; candidate: any }) => {
        if (!data?.targetUserId) return;
        this.io.to(data.targetUserId).emit('ice-candidate', { candidate: data.candidate, fromUserId: authenticatedUserId });
      });

      socket.on('end-call', (data: { targetUserId: string }) => {
        if (!data?.targetUserId) return;
        this.io.to(data.targetUserId).emit('call-ended', { fromUserId: authenticatedUserId });
      });

      socket.on('reject-call', (data: { targetUserId: string }) => {
        if (!data?.targetUserId) return;
        this.io.to(data.targetUserId).emit('call-rejected', { fromUserId: authenticatedUserId });
      });

      // Google Meet Interactive Feature Events
      socket.on('meeting-reaction', (data: { targetUserId: string; emoji: string; senderName?: string }) => {
        if (!data?.targetUserId) return;
        this.io.to(data.targetUserId).emit('meeting-reaction', {
          emoji: String(data.emoji || '').slice(0, 16),
          senderName: String(data.senderName || socket.data.email || 'Participant').slice(0, 80),
          senderId: authenticatedUserId,
        });
      });

      socket.on('meeting-raise-hand', (data: { targetUserId: string; isHandRaised: boolean; senderName?: string }) => {
        if (!data?.targetUserId) return;
        this.io.to(data.targetUserId).emit('meeting-raise-hand', {
          isHandRaised: Boolean(data.isHandRaised),
          senderName: String(data.senderName || socket.data.email || 'Participant').slice(0, 80),
          senderId: authenticatedUserId,
        });
      });

      socket.on('meeting-incall-message', (data: { targetUserId: string; text: string; senderName?: string; time?: string }) => {
        if (!data?.targetUserId) return;
        this.io.to(data.targetUserId).emit('meeting-incall-message', {
          text: String(data.text || '').slice(0, 2000),
          senderName: String(data.senderName || socket.data.email || 'Participant').slice(0, 80),
          senderId: authenticatedUserId,
          time: String(data.time || new Date().toISOString()).slice(0, 40),
        });
      });

      socket.on('meeting-captions', (data: { targetUserId: string; text: string; senderName?: string }) => {
        if (!data?.targetUserId) return;
        this.io.to(data.targetUserId).emit('meeting-captions', {
          text: String(data.text || '').slice(0, 1000),
          senderName: String(data.senderName || socket.data.email || 'Participant').slice(0, 80),
          senderId: authenticatedUserId,
        });
      });

      socket.on('meeting-recording-status', (data: { targetUserId: string; isRecording: boolean; senderName?: string }) => {
        if (!data?.targetUserId) return;
        this.io.to(data.targetUserId).emit('meeting-recording-status', {
          isRecording: Boolean(data.isRecording),
          senderName: String(data.senderName || socket.data.email || 'Participant').slice(0, 80),
          senderId: authenticatedUserId,
        });
      });

      socket.on('meeting-security-update', (data: { targetUserId: string; isMeetingLocked: boolean; senderName?: string }) => {
        if (!data?.targetUserId) return;
        this.io.to(data.targetUserId).emit('meeting-security-update', {
          isMeetingLocked: Boolean(data.isMeetingLocked),
          senderName: String(data.senderName || socket.data.email || 'Participant').slice(0, 80),
          senderId: authenticatedUserId,
        });
      });

      socket.on('disconnect', () => {
        if (this.connectedUsers.get(authenticatedUserId) === socket.id) {
          this.connectedUsers.delete(authenticatedUserId);
          Logger.info(`User ${authenticatedUserId} disconnected`);
          this.io.emit('user-status-changed', { userId: authenticatedUserId, online: false });
        }
      });
    });

    Logger.info('✅ WebSocket Server initialized with JWT handshake verification');
  }

  public static getOnlineUserIds(): string[] {
    return Array.from(this.connectedUsers.keys());
  }

  public static isUserOnline(userId: string): boolean {
    return this.connectedUsers.has(userId);
  }

  public static getIO(): SocketIOServer {
    if (!this.io) {
      throw new Error('Socket.io has not been initialized');
    }
    return this.io;
  }

  public static emitToUser(userId: string, event: string, payload: any) {
    if (this.io) {
      this.io.to(userId).emit(event, payload);
    }
  }
}
