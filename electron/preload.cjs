'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * Minimal, hardened preload bridge exposing only allowlisted desktop capabilities.
 * - contextIsolation is enabled
 * - nodeIntegration is disabled
 * - sandbox is enabled
 * - No raw ipcRenderer, filesystem, Node APIs, or secrets are exposed
 */
contextBridge.exposeInMainWorld('nazarethDesktop', Object.freeze({
  isDesktop: true,
  platform: process.platform,

  getAppInfo: () => ipcRenderer.invoke('nazareth:get-app-info'),
  checkConnectivity: () => ipcRenderer.invoke('nazareth:check-connectivity'),
  reloadApp: () => ipcRenderer.invoke('nazareth:reload-app'),

  biometric: Object.freeze({
    getStatus: () => ipcRenderer.invoke('nazareth:biometric:status'),
    listAdapters: () => ipcRenderer.invoke('nazareth:biometric:adapters'),
    checkConnection: (device) => ipcRenderer.invoke('nazareth:biometric:check-connection', device),
    initiateEnrollment: (input) => ipcRenderer.invoke('nazareth:biometric:initiate-enrollment', input),
    revokeEnrollment: (input) => ipcRenderer.invoke('nazareth:biometric:revoke-enrollment', input),
    getOfflineQueueSummary: () => ipcRenderer.invoke('nazareth:biometric:queue-summary'),
  }),
}));
