import { useEffect, useRef, useState } from 'react';
import io from 'socket.io-client';
import { toast } from 'sonner';
import { API_BASE_URL } from '@food/api/config';
import { userAPI } from '@food/api';
import { dispatchNotificationInboxRefresh } from '@food/hooks/useNotificationInbox';
import { shouldShowNotificationAlert } from '@food/utils/notificationDedupe';
import { getCustomerStatusLabel } from '@food/utils/orderStatus';

const debugLog = (...args) => {
  if (import.meta.env.DEV) {
    console.log('📬 [UserSocket]', ...args);
  }
};

const saveLocalNotification = (title, message, icon = "Bell") => {
  try {
    const saved = localStorage.getItem('food_user_notifications');
    const list = saved ? JSON.parse(saved) : [];
    
    const newNotif = {
      id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      title,
      message,
      read: false,
      timestamp: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      icon
    };
    
    const updatedList = [newNotif, ...list].slice(0, 20);
    localStorage.setItem('food_user_notifications', JSON.stringify(updatedList));
    
    window.dispatchEvent(new CustomEvent('notificationsUpdated'));
  } catch (error) {
    if (import.meta.env.DEV) {
      console.error('Failed to save local notification:', error);
    }
  }
};

/**
 * Hook for user to receive real-time order notifications.
 * Dispatches 'orderStatusNotification' custom event for OrderTrackingCard.
 */
export const useUserNotifications = () => {
  const socketRef = useRef(null);
  const [isConnected, setIsConnected] = useState(false);
  const [userId, setUserId] = useState(null);

  // Fetch current user ID
  useEffect(() => {
    const fetchUserId = async () => {
      try {
        const response = await userAPI.getProfile();
        if (response.data?.success && response.data.data?.user) {
          const user = response.data.data.user;
          const id = user._id?.toString() || user.userId || user.id;
          setUserId(id);
        }
      } catch (error) {
        // Not logged in or error
      }
    };
    fetchUserId();
  }, []);

  useEffect(() => {
    if (!API_BASE_URL || !String(API_BASE_URL).trim()) {
      setIsConnected(false);
      return;
    }
    if (!userId) {
      return;
    }

    // Normalize backend URL
    let backendUrl = import.meta.env.VITE_SOCKET_URL;
    if (!backendUrl) {
      backendUrl = API_BASE_URL;
      try {
        backendUrl = new URL(backendUrl).origin;
      } catch {
        backendUrl = String(backendUrl || "")
          .replace(/\/api\/v\d+\/?$/i, "")
          .replace(/\/api\/?$/i, "")
          .replace(/\/+$/, "");
      }
    }

    const socketUrl = `${backendUrl}`;
    
    // Auth token
    const token = localStorage.getItem('user_accessToken') || localStorage.getItem('accessToken');
    if (!token) return;

    debugLog('🔌 Connecting to User Socket.IO:', socketUrl);

    socketRef.current = io(socketUrl, {
      path: '/socket.io/',
      transports: ['polling', 'websocket'],
      reconnection: true,
      auth: { token }
    });

    socketRef.current.on('connect', () => {
      debugLog('✅ User Socket connected, userId:', userId);
      setIsConnected(true);
      if (typeof window !== 'undefined') window.orderSocketConnected = true;
      // Ask again for anything missed while the app was closed (e.g. a waiting handover OTP).
      socketRef.current?.emit('resync');
      // Backend auto-joins 'user:userId' room based on role/token in config/socket.js
    });

    socketRef.current.on('order_status_update', (data) => {
      debugLog('🔔 Order status update received:', data);
      
      const title = data.title || `Order #${data.orderId || 'Update'}`;
      // At the door only the OTP step changes, not the order status, so there is nothing new to say.
      const isOtpStep = !data.message && data.deliveryState?.currentPhase === 'at_drop';
      const message = isOtpStep
        ? ''
        : data.message || `Order status: ${getCustomerStatusLabel(data.orderStatus)}`;

      // The tracking page opens a second socket, so the same update can arrive twice.
      if (!isOtpStep && shouldShowNotificationAlert(`order_status_${data.orderMongoId || data.orderId}`, message)) {
        // Show toast alert
        toast.message(title, {
          description: message,
          duration: 8000
        });

        // Save to notification inbox list
        saveLocalNotification(title, message, "CheckCircle2");
      }

      // Dispatch custom event for OrderTrackingCard and other listeners
      const event = new CustomEvent('orderStatusNotification', {
        detail: {
          orderMongoId: data.orderMongoId,
          orderId: data.orderId,
          status: data.orderStatus,
          orderStatus: data.orderStatus, // Ensure compatibility with different UI checks
          title,
          message,
          note: data.note,
          deliveryState: data.deliveryState,
          deliveryVerification: data.deliveryVerification,
          timestamp: new Date().toISOString()
        }
      });
      window.dispatchEvent(event);
    });

    /** Customer receives handover OTP when partner confirms "reached drop" (never shown to partner). */
    socketRef.current.on('delivery_drop_otp', (payload) => {
      debugLog('🔐 Delivery handover OTP:', payload?.orderId);
      const otp = payload?.otp != null ? String(payload.otp) : '';
      const orderId = payload?.orderId != null ? String(payload.orderId) : '';
      const message = payload?.message != null ? String(payload.message) : '';
      window.dispatchEvent(
        new CustomEvent('deliveryDropOtp', {
          detail: {
            orderMongoId: payload?.orderMongoId,
            orderId,
            otp,
            message
          }
        })
      );
      // HandoverOtpBanner keeps the OTP on screen; here it is only added to the notification list, once.
      const title = 'Arrived at your doorstep';
      const textMessage = `${message} OTP: ${otp}`.trim();
      if (shouldShowNotificationAlert(`drop_otp_${payload?.orderMongoId || orderId}`, otp)) {
        saveLocalNotification(title, textMessage, "Gift");
      }
    });

    /** Live GPS of the rider delivering the customer's order (for the tracking map). */
    socketRef.current.on('location-update', (payload) => {
      const lat = Number(payload?.lat);
      const lng = Number(payload?.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      window.dispatchEvent(
        new CustomEvent('riderLocationUpdate', {
          detail: {
            orderId: payload?.orderId != null ? String(payload.orderId) : '',
            orderMongoId: payload?.orderMongoId != null ? String(payload.orderMongoId) : '',
            orderDisplayId: payload?.orderDisplayId != null ? String(payload.orderDisplayId) : '',
            lat,
            lng,
            heading: Number(payload?.heading) || 0,
            timestamp: payload?.timestamp || Date.now()
          }
        })
      );
    });

    socketRef.current.on('admin_notification', (payload) => {
      const title = payload?.title || 'Notification';
      const message = payload?.message || 'New broadcast notification received.';
      const broadcastId = payload?.id || payload?.broadcastId || '';
      const dedupeKey = broadcastId ? `broadcast_${broadcastId}` : `${title}:::${message}`;

      if (shouldShowNotificationAlert(dedupeKey, message)) {
        toast.message(title, {
          description: message,
          duration: 8000
        });
      }
      // Broadcast notifications are already stored in server inbox database.
      // Refresh inbox list so useNotificationInbox displays it directly without duplicating in localStorage.
      dispatchNotificationInboxRefresh();
    });

    socketRef.current.on('connect_error', (error) => {
      if (import.meta.env.DEV) {
        // debugLog('❌ Socket connection error:', error.message);
      }
      setIsConnected(false);
      if (typeof window !== 'undefined') window.orderSocketConnected = false;
    });

    socketRef.current.on('disconnect', (reason) => {
      debugLog('🔌 Socket disconnected:', reason);
      setIsConnected(false);
      if (typeof window !== 'undefined') window.orderSocketConnected = false;
    });

    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
  }, [userId]);

  return { isConnected };
};
