'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Modular, vendor-neutral biometric terminal bridge for the Nazareth Church System
 * Windows desktop application.
 *
 * Security & Honesty Rules:
 * - No raw fingerprint images or biometric templates are ever stored or transmitted.
 * - Template capture and 1:N matching happen strictly on the physical terminal.
 * - No simulated/dummy verification is allowed in production.
 * - Device-specific SDK communication belongs in registered adapters only after
 *   the actual terminal model and official vendor documentation are confirmed.
 *
 * Protocol specification: docs/BIOMETRIC_HARDWARE_BRIDGE.md
 * Shared web contract:    src/utils/biometric.ts (BiometricTerminalAdapter)
 */

const ALLOWED_PROTOCOLS = new Set([
  'HTTP Push / Local Bridge',
  'ADMS / Cloud Push',
  'Vendor SDK Webhook',
]);

function isNonEmptyString(val, maxLen = 200) {
  return typeof val === 'string' && val.trim().length > 0 && val.trim().length <= maxLen;
}

function sanitizeDeviceInfo(input) {
  if (!input || typeof input !== 'object') {
    throw new Error('Invalid biometric device payload.');
  }
  const protocol = typeof input.protocol === 'string' && ALLOWED_PROTOCOLS.has(input.protocol)
    ? input.protocol
    : 'HTTP Push / Local Bridge';

  return {
    id: isNonEmptyString(input.id, 120) ? input.id.trim() : '',
    deviceName: isNonEmptyString(input.deviceName, 120) ? input.deviceName.trim() : '',
    serialNumber: isNonEmptyString(input.serialNumber, 120) ? input.serialNumber.trim() : '',
    protocol,
    endpointUrl: isNonEmptyString(input.endpointUrl, 300) ? input.endpointUrl.trim() : undefined,
  };
}

/**
 * Default adapter used until a confirmed hardware terminal SDK/bridge is registered.
 */
const unconfiguredAdapter = {
  id: 'unconfigured',
  protocolName: 'Unconfigured Hardware Adapter',
  supportedModels: [
    'ZKTeco (ADMS Push / official SDK bridge)',
    'Suprema (BioStar 2 webhook bridge)',
    'Hikvision (ISAPI Access Control bridge)',
    'DigitalPersona / HID (official Windows SDK bridge)',
  ],
  async checkConnection() {
    return {
      online: false,
      details:
        'No physical biometric terminal adapter is configured yet. Confirm the terminal manufacturer/model and install its official Windows SDK or local bridge.',
    };
  },
  async initiateEnrollment() {
    return {
      accepted: false,
      reason:
        'Enrollment cannot start until a confirmed biometric terminal adapter is configured. Use manual attendance check-in in the meantime.',
    };
  },
  async revokeEnrollment() {
    return {
      revoked: false,
      reason: 'No physical biometric terminal adapter is configured yet.',
    };
  },
};

function createBiometricBridge(userDataDir) {
  const queueFilePath = path.join(userDataDir, 'biometric-offline-queue.json');
  const adapters = new Map();
  let activeAdapterId = 'unconfigured';

  adapters.set(unconfiguredAdapter.id, unconfiguredAdapter);

  function loadQueue() {
    try {
      if (!fs.existsSync(queueFilePath)) {
        return { processedEventIds: [], pendingEvents: [] };
      }
      const raw = fs.readFileSync(queueFilePath, 'utf8');
      const parsed = JSON.parse(raw);
      return {
        processedEventIds: Array.isArray(parsed.processedEventIds)
          ? parsed.processedEventIds.filter((id) => typeof id === 'string')
          : [],
        pendingEvents: Array.isArray(parsed.pendingEvents) ? parsed.pendingEvents : [],
      };
    } catch {
      return { processedEventIds: [], pendingEvents: [] };
    }
  }

  function saveQueue(queue) {
    try {
      if (!fs.existsSync(userDataDir)) {
        fs.mkdirSync(userDataDir, { recursive: true });
      }
      // Cap retained processed IDs to avoid unbounded growth while preserving recent idempotency
      const normalized = {
        processedEventIds: queue.processedEventIds.slice(-5000),
        pendingEvents: queue.pendingEvents.slice(-2000),
      };
      const tmpPath = `${queueFilePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(normalized, null, 2), 'utf8');
      fs.renameSync(tmpPath, queueFilePath);
    } catch (err) {
      console.warn('[BiometricBridge] Failed to persist offline queue:', err.message);
    }
  }

  function getActiveAdapter() {
    return adapters.get(activeAdapterId) || unconfiguredAdapter;
  }

  /**
   * Register a real vendor adapter implementation (e.g., ZKTeco, Suprema, Hikvision, HID).
   * Required methods: protocolName, checkConnection, initiateEnrollment, revokeEnrollment.
   */
  function registerAdapter(id, adapter) {
    if (!isNonEmptyString(id, 60)) {
      throw new Error('Adapter ID must be a non-empty string.');
    }
    const requiredMethods = ['checkConnection', 'initiateEnrollment', 'revokeEnrollment'];
    for (const fn of requiredMethods) {
      if (!adapter || typeof adapter[fn] !== 'function') {
        throw new Error(`Biometric adapter "${id}" is missing required method "${fn}".`);
      }
    }
    adapters.set(id, { id, ...adapter });
  }

  function selectAdapter(id) {
    if (!adapters.has(id)) {
      throw new Error(`Unknown biometric adapter "${id}".`);
    }
    activeAdapterId = id;
    return getStatus();
  }

  function listAdapters() {
    return Array.from(adapters.values()).map((adapter) => ({
      id: adapter.id,
      protocolName: adapter.protocolName || adapter.id,
      active: adapter.id === activeAdapterId,
      supportedModels: Array.isArray(adapter.supportedModels) ? adapter.supportedModels : [],
    }));
  }

  function getStatus() {
    const adapter = getActiveAdapter();
    const queue = loadQueue();
    return {
      configured: adapter.id !== 'unconfigured',
      activeAdapterId: adapter.id,
      protocolName: adapter.protocolName || adapter.id,
      hardwareConnected: false,
      pendingQueueCount: queue.pendingEvents.length,
      manualFallbackAvailable: true,
      message:
        adapter.id === 'unconfigured'
          ? 'No physical biometric terminal is configured yet. Manual attendance check-in remains active.'
          : `Adapter "${adapter.protocolName}" loaded. Verify device connection before check-in.`,
    };
  }

  /**
   * Enqueue a verified terminal event safely while offline.
   * Rejects malformed payloads, raw images/templates, and duplicate event IDs.
   */
  function enqueueVerifiedEvent(event) {
    if (!event || typeof event !== 'object') {
      return { queued: false, reason: 'Invalid event payload.' };
    }
    // Never accept raw fingerprint images or biometric template fields
    if ('fingerprintImage' in event || 'template' in event || 'biometricTemplate' in event || 'rawImage' in event) {
      return {
        queued: false,
        reason: 'Raw fingerprint images and biometric templates are not accepted.',
      };
    }
    if (!isNonEmptyString(event.deviceEventId, 120) || !isNonEmptyString(event.deviceUserId, 100)) {
      return {
        queued: false,
        reason: 'Both deviceEventId and deviceUserId are required.',
      };
    }
    const eventTimestamp =
      typeof event.eventTimestamp === 'string' && !Number.isNaN(Date.parse(event.eventTimestamp))
        ? new Date(event.eventTimestamp).toISOString()
        : new Date().toISOString();

    const queue = loadQueue();
    const eventId = event.deviceEventId.trim();

    if (
      queue.processedEventIds.includes(eventId) ||
      queue.pendingEvents.some((e) => e.deviceEventId === eventId)
    ) {
      return {
        queued: false,
        duplicate: true,
        reason: 'Duplicate device event already recorded or queued.',
      };
    }

    const sanitized = {
      deviceEventId: eventId,
      deviceUserId: event.deviceUserId.trim(),
      eventTimestamp,
      queuedAt: new Date().toISOString(),
    };

    queue.pendingEvents = [...queue.pendingEvents, sanitized].sort((a, b) =>
      a.eventTimestamp.localeCompare(b.eventTimestamp),
    );
    saveQueue(queue);
    return { queued: true, event: sanitized, pendingCount: queue.pendingEvents.length };
  }

  function getOfflineQueueSummary() {
    const queue = loadQueue();
    return {
      pendingCount: queue.pendingEvents.length,
      processedCount: queue.processedEventIds.length,
      oldestPendingTimestamp: queue.pendingEvents[0]?.eventTimestamp || null,
    };
  }

  return {
    registerAdapter,
    selectAdapter,
    listAdapters,
    getStatus,
    enqueueVerifiedEvent,
    getOfflineQueueSummary,
    async checkConnection(deviceInput) {
      const device = sanitizeDeviceInfo(deviceInput);
      return getActiveAdapter().checkConnection(device);
    },
    async initiateEnrollment(input) {
      if (!input || !input.consentGiven) {
        return {
          accepted: false,
          reason: 'Explicit member biometric consent is required before enrollment.',
        };
      }
      if (!isNonEmptyString(input.memberId, 120) || !isNonEmptyString(input.deviceUserId, 100)) {
        return { accepted: false, reason: 'Invalid member or device identifier.' };
      }
      const device = sanitizeDeviceInfo(input.device);
      return getActiveAdapter().initiateEnrollment({
        device,
        memberId: input.memberId.trim(),
        deviceUserId: input.deviceUserId.trim(),
        fingerLabel: isNonEmptyString(input.fingerLabel, 60) ? input.fingerLabel.trim() : 'Right Thumb',
      });
    },
    async revokeEnrollment(input) {
      if (!input || !isNonEmptyString(input.deviceUserId, 100)) {
        return { revoked: false, reason: 'Invalid device user identifier.' };
      }
      const device = sanitizeDeviceInfo(input.device);
      return getActiveAdapter().revokeEnrollment({
        device,
        deviceUserId: input.deviceUserId.trim(),
      });
    },
  };
}

module.exports = {
  createBiometricBridge,
  unconfiguredAdapter,
};
