/**
 * No-op Socket.IO shim — site-ops relies on polling fallbacks via useLiveTableUpdates.
 */

export const getSocket = () => ({
  connected: false,
  on() {},
  off() {},
  emit() {},
  disconnect() {},
});

export const joinSocketRooms = () => {};

export const onDbChange = () => () => {};

export const onNotificationNew = () => () => {};

export const matchesDbChange = () => false;
