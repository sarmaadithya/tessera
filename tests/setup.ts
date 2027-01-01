// Node before version 21 has no navigator; the app always has one
if (typeof globalThis.navigator === 'undefined') Object.defineProperty(globalThis, 'navigator', { value: { platform: 'Linux x86_64', userAgent: 'node' }, configurable: true });
