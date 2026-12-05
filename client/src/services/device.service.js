const DEVICE_ID_KEY = 'conversa_device_id';

export const getDeviceInfo = () => {
  let deviceId = localStorage.getItem(DEVICE_ID_KEY);
  if (!deviceId) {
    deviceId = globalThis.crypto?.randomUUID?.() || `device-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(DEVICE_ID_KEY, deviceId);
  }
  const agent = navigator.userAgent || '';
  const deviceType = /Mobi|Android|iPhone/i.test(agent) ? 'phone' : /Macintosh|Windows|Linux/i.test(agent) ? 'laptop' : 'browser';
  const deviceName = deviceType === 'phone' ? 'Phone' : deviceType === 'laptop' ? 'Computer' : 'This browser';
  return { deviceId, deviceType, deviceName };
};
