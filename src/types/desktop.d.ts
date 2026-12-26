export interface NazarethDesktopAppInfo {
  name: string;
  version: string;
  platform: string;
  arch: string;
  appUrl: string;
  mode: 'local' | 'cloud-sync';
}

export interface NazarethDesktopBiometricAdapter {
  id: string;
  protocolName: string;
  active: boolean;
  supportedModels: string[];
}

export interface NazarethDesktopBiometricStatus {
  configured: boolean;
  activeAdapterId: string;
  protocolName: string;
  hardwareConnected: boolean;
  pendingQueueCount: number;
  manualFallbackAvailable: boolean;
  message: string;
}

export interface NazarethDesktopAPI {
  readonly isDesktop: true;
  readonly platform: string;
  getAppInfo: () => Promise<NazarethDesktopAppInfo>;
  checkConnectivity: () => Promise<{ online: boolean; status?: number; target: string; error?: string }>;
  reloadApp: () => Promise<{ ok: boolean }>;
  biometric: {
    getStatus: () => Promise<NazarethDesktopBiometricStatus>;
    listAdapters: () => Promise<NazarethDesktopBiometricAdapter[]>;
    checkConnection: (device: {
      id: string;
      deviceName: string;
      serialNumber: string;
      protocol: string;
      endpointUrl?: string;
    }) => Promise<{ online: boolean; details?: string }>;
    initiateEnrollment: (input: {
      device: {
        id: string;
        deviceName: string;
        serialNumber: string;
        protocol: string;
        endpointUrl?: string;
      };
      memberId: string;
      deviceUserId: string;
      fingerLabel: string;
      consentGiven: boolean;
    }) => Promise<{ accepted: boolean; reason?: string }>;
    revokeEnrollment: (input: {
      device: {
        id: string;
        deviceName: string;
        serialNumber: string;
        protocol: string;
        endpointUrl?: string;
      };
      deviceUserId: string;
    }) => Promise<{ revoked: boolean; reason?: string }>;
    getOfflineQueueSummary: () => Promise<{
      pendingCount: number;
      processedCount: number;
      oldestPendingTimestamp: string | null;
    }>;
  };
}

declare global {
  interface Window {
    nazarethDesktop?: NazarethDesktopAPI;
  }
}

export {};
