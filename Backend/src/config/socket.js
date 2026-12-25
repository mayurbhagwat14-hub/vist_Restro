import { Server } from 'socket.io';
import { config } from './env.js';
import { logger } from '../utils/logger.js';
import { verifyAccessToken } from '../core/auth/token.util.js';
import { getFirebaseDB } from './firebase.js';
import { FoodAdmin } from '../core/admin/admin.model.js';

let io = null;

function logDeliverySocket(message, extra = {}) {
    const suffix = Object.keys(extra).length ? ` ${JSON.stringify(extra)}` : '';
    logger.info(`[DeliverySocket] ${message}${suffix}`);
}

function getTokenFromHandshake(socket) {
    const authToken = socket?.handshake?.auth?.token;
    if (typeof authToken === 'string' && authToken.trim()) return authToken.trim();
    const header = socket?.handshake?.headers?.authorization || socket?.handshake?.headers?.Authorization;
    if (typeof header === 'string' && header.startsWith('Bearer ')) return header.substring(7).trim();
    const queryToken = socket?.handshake?.query?.token;
    if (typeof queryToken === 'string' && queryToken.trim()) return queryToken.trim();
    return null;
}

function maskToken(token) {
    if (!token || typeof token !== 'string') return null;
    const trimmed = token.trim();
    if (!trimmed) return null;
    return `${trimmed.slice(0, 12)}...${trimmed.slice(-6)}`;
}

const roomNames = {
    // `id?._id` lets callers pass a populated document as well as a plain id.
    restaurant: (id) => `restaurant:${String(id?._id || id)}`,
    user: (id) => `user:${String(id?._id || id)}`,
    delivery: (id) => `delivery:${String(id?._id || id)}`,
    tracking: (orderId) => `tracking:${String(orderId)}`,
    admin: () => 'admin-orders',
    superAdmin: () => 'super-admins',
    adminUser: (id) => `admin:${String(id?._id || id)}`
};

const isActiveAdmin = (admin) => Boolean(admin) && !admin.isDeleted && admin.isActive !== false;
const isSubAdmin = (admin) => admin?.adminType === 'sub_admin';
const canSeeOrders = (admin) =>
    isActiveAdmin(admin) && (!isSubAdmin(admin) || Boolean(admin.permissions?.order_management?.includes('view')));

/** Puts an admin socket in the rooms its current permissions allow. Returns true when it may see orders. */
async function joinAdminRooms(socket) {
    try {
        const admin = await FoodAdmin.findById(socket.user?.userId)
            .select('adminType permissions isActive isDeleted')
            .lean();
        if (!isActiveAdmin(admin)) return false;
        socket.join(roomNames.adminUser(admin));
        if (!isSubAdmin(admin)) socket.join(roomNames.superAdmin());
        if (!canSeeOrders(admin)) return false;
        socket.join(roomNames.admin());
        return true;
    } catch (err) {
        logger.warn(`Admin room join failed for socket ${socket.id}: ${err.message}`);
        return false;
    }
}

/** Applies a sub-admin's changed permissions or status to the sockets they already have open. */
export function syncSubAdminRooms(admin) {
    if (!io || !admin?._id) return;
    const sockets = io.in(roomNames.adminUser(admin));
    if (canSeeOrders(admin)) sockets.socketsJoin(roomNames.admin());
    else sockets.socketsLeave(roomNames.admin());
}

/**
 * Cache of orderId (display "FOD-…" or Mongo id) -> { mongoId, displayId, userId, partnerId }.
 * Live GPS arrives every few seconds; this avoids a DB read per point. Entries expire after 60s
 * so a reassignment to another rider is picked up quickly.
 */
const trackedOrderCache = new Map();
const TRACKED_ORDER_TTL_MS = 60000;

async function resolveTrackedOrder(orderKey) {
    const key = String(orderKey || '').trim();
    if (!key) return null;
    const cached = trackedOrderCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached;
    try {
        const { FoodOrder } = await import('../modules/food/orders/models/order.model.js');
        const { buildOrderIdentityFilter } = await import('../modules/food/orders/services/order.helpers.js');
        const filter = buildOrderIdentityFilter(key);
        if (!filter) return null;
        const order = await FoodOrder.findOne(filter).select('_id order_id userId dispatch.deliveryPartnerId').lean();
        if (!order) return null;
        const info = {
            mongoId: String(order._id),
            displayId: order.order_id ? String(order.order_id) : null,
            userId: order.userId ? String(order.userId) : null,
            partnerId: order.dispatch?.deliveryPartnerId ? String(order.dispatch.deliveryPartnerId) : null,
            lastPersistAt: cached?.lastPersistAt || 0,
            expiresAt: Date.now() + TRACKED_ORDER_TTL_MS,
        };
        trackedOrderCache.set(key, info);
        if (trackedOrderCache.size > 5000) trackedOrderCache.delete(trackedOrderCache.keys().next().value);
        return info;
    } catch (err) {
        logger.warn(`resolveTrackedOrder failed for ${key}: ${err.message}`);
        return null;
    }
}

/**
 * Initializes Socket.IO with the provided HTTP server.
 * When REDIS_ENABLED=true and REDIS_URL is set, attaches Redis adapter for horizontal scaling.
 * @param {import('http').Server} server
 * @returns {Promise<Server>}
 */
export const initSocket = async (server) => {
    io = new Server(server, {
        cors: {
            origin: (origin, callback) => {
                // Return true to dynamically accept the requesting origin (localhost, 127.0.0.1, mobile clients, etc.)
                callback(null, true);
            },
            credentials: true,
            methods: ['GET', 'POST', 'OPTIONS'],
            allowedHeaders: ['*']
        }
    });

    // Socket auth middleware (Bearer token).
    io.use((socket, next) => {
        try {
            const token = getTokenFromHandshake(socket);
            if (!token) {
                logger.warn(`Socket auth failed: token missing for socket ${socket.id}`);
                logger.warn(`[DeliverySocket] Handshake auth missing`, {
                    socketId: socket.id,
                    origin: socket?.handshake?.headers?.origin || null,
                    host: socket?.handshake?.headers?.host || null,
                    userAgent: socket?.handshake?.headers?.['user-agent'] || null,
                    hasAuthToken: Boolean(socket?.handshake?.auth?.token),
                    hasAuthorizationHeader: Boolean(
                        socket?.handshake?.headers?.authorization || socket?.handshake?.headers?.Authorization
                    ),
                    hasQueryToken: Boolean(socket?.handshake?.query?.token),
                });
                return next(new Error('AUTH_MISSING'));
            }
            logger.info(`[DeliverySocket] Handshake token received`, {
                socketId: socket.id,
                origin: socket?.handshake?.headers?.origin || null,
                host: socket?.handshake?.headers?.host || null,
                transport: socket?.handshake?.query?.transport || null,
                tokenPreview: maskToken(token),
            });
            const decoded = verifyAccessToken(token);
            socket.user = { userId: decoded.userId, role: decoded.role };
            logger.info(`Socket auth success: ${decoded.role}:${decoded.userId} for socket ${socket.id}`);
            return next();
        } catch (err) {
            logger.error(`Socket auth failed for socket ${socket.id}: ${err.message}`);
            logger.error(`[DeliverySocket] Handshake auth invalid`, {
                socketId: socket.id,
                origin: socket?.handshake?.headers?.origin || null,
                host: socket?.handshake?.headers?.host || null,
                transport: socket?.handshake?.query?.transport || null,
                tokenPreview: maskToken(getTokenFromHandshake(socket)),
                errorMessage: err.message,
                errorName: err.name || null,
            });
            return next(new Error('AUTH_INVALID'));
        }
    });

    if (config.redisEnabled && config.redisUrl) {
        try {
            const { createAdapter } = await import('@socket.io/redis-adapter');
            const { createClient } = await import('redis');
            const pubClient = createClient({ url: config.redisUrl });
            const subClient = pubClient.duplicate();
            pubClient.on('error', (err) => logger.error(`Socket.IO Redis pub client: ${err.message}`));
            subClient.on('error', (err) => logger.error(`Socket.IO Redis sub client: ${err.message}`));
            await Promise.all([pubClient.connect(), subClient.connect()]);
            io.adapter(createAdapter(pubClient, subClient));
            logger.info('Socket.IO Redis adapter attached for horizontal scaling');
        } catch (err) {
            logger.warn(`Socket.IO Redis adapter skipped (using in-memory): ${err.message}`);
        }
    }

    io.on('connection', (socket) => {
        const userId = socket.user?.userId;
        const role = socket.user?.role;
        logger.info(`Socket client connected: ${socket.id} (${role || 'UNKNOWN'}:${userId || '-'})`);

        // Auto-join role rooms (lets us emit without a custom join).
        if (userId && role) {
            if (role === 'ADMIN') {
                void joinAdminRooms(socket);
            }
            if (role === 'RESTAURANT') socket.join(roomNames.restaurant(userId));
            if (role === 'USER') socket.join(roomNames.user(userId));
            if (role === 'DELIVERY_PARTNER') {
                socket.join(roomNames.delivery(userId));
                logDeliverySocket('Auto-joined delivery room on connect', {
                    socketId: socket.id,
                    deliveryPartnerId: String(userId),
                    room: roomNames.delivery(userId),
                });
            }
        }

        // Explicit join (used by admin dashboard).
        socket.on('join-admin-orders', async () => {
            if (socket.user?.role !== 'ADMIN') {
                logger.warn(`Non-admin socket ${socket.id} tried to join admin-orders`);
                return;
            }
            if (!(await joinAdminRooms(socket))) return;
            logger.info(`Socket ${socket.id} (ADMIN) joined admin-orders room`);
            socket.emit('admin-room-joined', { room: 'admin-orders' });
        });

        // Explicit join (used by existing restaurant client hook).
        socket.on('join-restaurant', (restaurantId) => {
            if (socket.user?.role !== 'RESTAURANT') return;
            // Security: only join your own restaurant room.
            if (String(socket.user?.userId) !== String(restaurantId)) return;
            socket.join(roomNames.restaurant(restaurantId));
            socket.emit('restaurant-room-joined', { room: roomNames.restaurant(restaurantId), restaurantId: String(restaurantId) });
        });

        // Explicit join (used by existing delivery client hook).
        socket.on('join-delivery', (deliveryPartnerId) => {
            if (socket.user?.role !== 'DELIVERY_PARTNER') {
                logDeliverySocket('Rejected join-delivery for non-delivery role', {
                    socketId: socket.id,
                    role: socket.user?.role || 'UNKNOWN',
                    requestedDeliveryPartnerId: String(deliveryPartnerId || ''),
                });
                return;
            }
            // Security: only join your own delivery room.
            if (String(socket.user?.userId) !== String(deliveryPartnerId)) {
                logDeliverySocket('Rejected join-delivery due to user mismatch', {
                    socketId: socket.id,
                    authDeliveryPartnerId: String(socket.user?.userId || ''),
                    requestedDeliveryPartnerId: String(deliveryPartnerId || ''),
                });
                return;
            }
            const room = roomNames.delivery(deliveryPartnerId);
            socket.join(room);
            const roomSize = io?.sockets?.adapter?.rooms?.get(room)?.size || 0;
            logDeliverySocket('Delivery room joined', {
                socketId: socket.id,
                deliveryPartnerId: String(deliveryPartnerId),
                room,
                roomSize,
            });
            socket.emit('delivery-room-joined', { room, deliveryPartnerId: String(deliveryPartnerId) });
        });

        // ─── Live Tracking Events ───────────────────────────────────────

        // Users / restaurants subscribe to an order's real-time tracking room.
        socket.on('join-tracking', (orderId) => {
            if (!orderId) return;
            const role = socket.user?.role;
            if (role !== 'USER' && role !== 'RESTAURANT' && role !== 'DELIVERY_PARTNER') return;
            const room = roomNames.tracking(orderId);
            socket.join(room);
            logger.info(`Socket ${socket.id} (${role}:${userId}) joined tracking room ${room}`);
            socket.emit('tracking-room-joined', { room, orderId: String(orderId) });
        });

        // Delivery partner emits live GPS location for an active order.
        // Broadcasts to the tracking room so users see the bike move in real time.
        const _lastLocationBroadcast = {};
        socket.on('update-location', async (data) => {
            if (socket.user?.role !== 'DELIVERY_PARTNER') return;
            if (!data || !data.orderId) return;

            const lat = Number(data.lat);
            const lng = Number(data.lng);
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
            if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return;

            const heading = Number.isFinite(Number(data.heading)) ? Number(data.heading) : 0;
            const speed = Number.isFinite(Number(data.speed)) ? Number(data.speed) : 0;
            const accuracy = Number.isFinite(Number(data.accuracy)) ? Number(data.accuracy) : null;

            // Throttle: max one broadcast per 2s per orderId
            const now = Date.now();
            const lastTS = _lastLocationBroadcast[data.orderId] || 0;
            if (now - lastTS < 2000) return;
            _lastLocationBroadcast[data.orderId] = now;

            const payload = {
                orderId: String(data.orderId),
                deliveryPartnerId: String(userId),
                lat,
                lng,
                boy_lat: lat, // Add boy_lat/lng for compatibility
                boy_lng: lng,
                riderLocation: [lat, lng], // Add array format for safety
                heading,
                speed,
                accuracy,
                timestamp: now
            };

            logDeliverySocket('Location update received', {
                socketId: socket.id,
                deliveryPartnerId: String(userId),
                orderId: String(data.orderId),
                lat,
                lng,
                status: data.status || 'on_the_way',
            });

            // Resolve the order so only the ASSIGNED rider can broadcast, and so the update reaches
            // the customer even though the rider app does not send userId.
            const orderInfo = await resolveTrackedOrder(data.orderId);
            if (orderInfo && orderInfo.partnerId && orderInfo.partnerId !== String(userId)) {
                logDeliverySocket('Ignored location for order not assigned to this rider', {
                    deliveryPartnerId: String(userId),
                    orderId: String(data.orderId),
                });
                return;
            }
            if (orderInfo) {
                payload.orderMongoId = orderInfo.mongoId;
                payload.orderDisplayId = orderInfo.displayId;
            }

            // Broadcast to tracking rooms (both id forms) and the customer's own room.
            const trackingRooms = new Set([roomNames.tracking(data.orderId)]);
            if (orderInfo?.mongoId) trackingRooms.add(roomNames.tracking(orderInfo.mongoId));
            if (orderInfo?.displayId) trackingRooms.add(roomNames.tracking(orderInfo.displayId));
            for (const room of trackingRooms) socket.to(room).emit('location-update', payload);

            const customerId = orderInfo?.userId || data.userId;
            if (customerId) {
                socket.to(roomNames.user(customerId)).emit('location-update', payload);
            }

            // Persist the latest point on the order (throttled) so the customer's map shows the
            // rider after a reload or when the socket is down (no Redis needed).
            if (orderInfo?.mongoId && now - (orderInfo.lastPersistAt || 0) >= 10000) {
                orderInfo.lastPersistAt = now;
                try {
                    const { FoodOrder } = await import('../modules/food/orders/models/order.model.js');
                    await FoodOrder.updateOne(
                        { _id: orderInfo.mongoId },
                        { $set: { lastRiderLocation: { type: 'Point', coordinates: [lng, lat] }, lastRiderLocationAt: new Date(now) } }
                    );
                } catch (e) {
                    logger.warn(`Persist rider location failed: ${e.message}`);
                }
            }

            if (data.restaurantId) {
                socket.to(roomNames.restaurant(data.restaurantId)).emit('location-update', payload);
            }

            // ─── Scalable Persistence (BullMQ + Redis "Hot" Buffering) ───
            try {
                const { getTrackingQueue } = await import('../queues/index.js');
                const { getRedisClient } = await import('../config/redis.js');
                const trackingQueue = getTrackingQueue();
                const redis = getRedisClient();

                if (trackingQueue && redis) {
                    const coordString = JSON.stringify({ lat, lng, timestamp: now });
                    
                    // 1. Immediately buffer the newest location in high-speed Redis Hash (HOT storage)
                    await Promise.all([
                        redis.hSet('rider:locations:hot', String(userId), coordString),
                        redis.hSet('order:locations:hot', String(data.orderId), coordString)
                    ]);

                    // 2. Schedule a deferred MongoDB write (COLD storage)
                    // jobId debulks updates: if a job is already waiting, BullMQ ignores the new add()
                    // Delay (30s) ensures we don't spam MongoDB while the rider is moving fast
                    const syncJobId = `sync:loc:${data.orderId}`;
                    trackingQueue.add('sync-hot-locations', 
                        { userId, orderId: data.orderId }, 
                        { jobId: syncJobId, delay: 30000, removeOnComplete: true }
                    ).catch(e => logger.error(`BullMQ sync schedule failed: ${e.message}`));
                }
            } catch (err) {
                logger.error(`Real-time persistence layer error: ${err.message}`);
            }

            // ─── Firebase Realtime Database Sync (Cost Optimization) ───
            try {
                const db = getFirebaseDB();
                if (db) {
                    // 1. Update order-specific tracking node
                    const orderRef = db.ref(`active_orders/${data.orderId}`);
                    orderRef.update({
                        lat,
                        lng,
                        boy_lat: lat,
                        boy_lng: lng,
                        heading,
                        speed,
                        accuracy,
                        last_updated: now,
                        status: data.status || 'on_the_way'
                    }).catch(e => logger.error(`Firebase orderRef update error: ${e.message}`));

                    // 2. Update global delivery boy status node
                    const boyRef = db.ref(`delivery_boys/${userId}`);
                    boyRef.update({
                        lat,
                        lng,
                        accuracy,
                        last_updated: now,
                        status: 'online'
                    }).catch(e => logger.error(`Firebase boyRef update error: ${e.message}`));
                }
            } catch (err) {
                // Silently skip if Firebase not initialized yet
                logger.debug(`Firebase RTDB sync skipped: ${err.message}`);
            }
        });

        // Leave tracking room on user navigation away.
        socket.on('leave-tracking', (orderId) => {
            if (!orderId) return;
            const room = roomNames.tracking(orderId);
            socket.leave(room);
        });

        socket.on('disconnect', () => {
            logger.info(`Socket client disconnected: ${socket.id}`);
        });

        // 🆕 Resync State on Reconnect
        socket.on('resync', async () => {
          try {
            if (role === 'DELIVERY_PARTNER') {
              logDeliverySocket('Resync requested', {
                socketId: socket.id,
                deliveryPartnerId: String(userId || ''),
              });
            }
            const { resyncState } = await import('../modules/food/orders/services/order.service.js');
            const state = await resyncState(userId, role);
            if (state.activeOrder) {
              const eventName = role === 'USER' ? 'order_state' : 'active_order';
              socket.emit(eventName, state.activeOrder);
              if (role === 'DELIVERY_PARTNER') {
                logDeliverySocket('Resync emitted active order', {
                  socketId: socket.id,
                  deliveryPartnerId: String(userId || ''),
                  orderId: String(
                    state.activeOrder?.orderId ||
                    state.activeOrder?.orderMongoId ||
                    ''
                  ),
                  eventName,
                });
              }
              
              // Re-emit OTP if user is in drop phase
              if (role === 'USER' && state.activeOrder.handoverOtp) {
                socket.emit('delivery_drop_otp', {
                  orderId: state.activeOrder.orderId,
                  otp: state.activeOrder.handoverOtp,
                  message: 'Share this OTP with your delivery partner.'
                });
              }
            }
            socket.emit('resync_complete', { timestamp: Date.now() });
            if (role === 'DELIVERY_PARTNER') {
              logDeliverySocket('Resync complete', {
                socketId: socket.id,
                deliveryPartnerId: String(userId || ''),
                hasActiveOrder: Boolean(state.activeOrder),
              });
            }
          } catch (err) {
            logger.error(`Resync failed for ${role}:${userId} — ${err.message}`);
          }
        });
    });

    logger.info('Socket.IO infrastructure initialized');

    // ─── Public Namespace (No Auth) ─────────────────────────────────
    // Used for real-time admin→user updates (grocery, services, food, banners)
    const publicNs = io.of('/public');
    publicNs.on('connection', (socket) => {
        logger.info(`Public socket connected: ${socket.id}`);
        socket.join('public:updates');

        socket.on('disconnect', () => {
            logger.info(`Public socket disconnected: ${socket.id}`);
        });
    });
    logger.info('Public socket namespace /public initialized (no auth)');

    return io;
};

/**
 * Returns the initialized Socket.IO instance.
 * @returns {Server | null}
 */
export const getIO = () => {
    if (!io) {
        logger.warn('Socket.IO not initialized');
    }
    return io;
};

/**
 * Broadcasts a real-time update to all connected public clients.
 * Used by admin controllers after CRUD operations.
 * @param {string} eventName - e.g. 'grocery:category:update', 'services:item:update'
 * @param {object} payload - data to send (e.g. { action: 'create', data: {...} })
 */
export const broadcastPublicUpdate = (eventName, payload = {}) => {
    try {
        if (!io) {
            logger.warn(`broadcastPublicUpdate: Socket.IO not initialized, skipping ${eventName}`);
            return;
        }
        const publicNs = io.of('/public');
        publicNs.to('public:updates').emit(eventName, {
            ...payload,
            timestamp: Date.now()
        });
        logger.info(`Public broadcast: ${eventName} — ${payload.action || 'update'}`);
    } catch (err) {
        logger.warn(`broadcastPublicUpdate failed for ${eventName}: ${err.message}`);
    }
};

/**
 * Broadcasts an order status or details update to the admin dashboard orders room.
 * @param {string} orderId
 */
export const broadcastOrderUpdateToAdmin = (orderId) => {
    try {
        if (!io) {
            logger.warn(`broadcastOrderUpdateToAdmin: Socket.IO not initialized, skipping ${orderId}`);
            return;
        }
        io.to('admin-orders').emit("admin_order_update", { orderId, timestamp: Date.now() });
        logger.info(`Admin order update broadcast: ${orderId}`);
    } catch (err) {
        logger.warn(`broadcastOrderUpdateToAdmin failed for ${orderId}: ${err.message}`);
    }
};

export const rooms = roomNames;
