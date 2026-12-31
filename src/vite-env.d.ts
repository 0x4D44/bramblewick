/// <reference types="vite/client" />

declare const __BRAMBLEWICK_CHANNEL__: 'preview' | 'release';
declare const __BRAMBLEWICK_STORAGE_PREFIX__: 'bramblewick-preview' | 'bramblewick';
declare const __BRAMBLEWICK_VERSION__: string;
declare const __BRAMBLEWICK_BUILD_ID__: string;

interface BramblewickDiagnostics {
  readonly channel: 'preview' | 'release';
  readonly storagePrefix: 'bramblewick-preview' | 'bramblewick';
  readonly version: string;
  readonly buildId: string;
  readonly standalone: boolean;
  readonly almanacEnabled: boolean;
  readonly webgl: 'webgl2' | 'webgl1' | 'unavailable';
  frameCount: number;
}

interface Window {
  __BRAMBLEWICK__?: BramblewickDiagnostics;
}
