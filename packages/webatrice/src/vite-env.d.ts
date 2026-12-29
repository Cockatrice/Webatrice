/// <reference types="vite/client" />
/// <reference types="vitest/globals" />

declare const __WEBATRICE_VERSION__: string;
declare const __WEBATRICE_BUILD_DATE__: string;
declare const __WEBATRICE_COMMIT__: string;
declare const __INCOMPLETE_LANGUAGES__: readonly string[];
declare const __AI_LANGUAGES__: readonly string[];
declare const __LOCALE_VERSIONS__: Readonly<Record<string, string>>;
declare const __SOUND_ALIASES__: Readonly<Record<string, string>>;

// Ambient globals. This file has no imports/exports, so it's already global
// scope — `interface Window` merges into the DOM lib's Window without a
// `declare global` wrapper.
interface Window {
  // gtag()'s real overload set is enormous (js, config, event, get, set,
  // consent…). We only invoke `event` from app code, so a loose rest-args type
  // keeps the surface minimal without pulling in @types/gtag.
  gtag?: (...args: unknown[]) => void;
  dataLayer?: unknown[];
  Cockatrice?: {
    browserSupport?: {
      missingRequired: string[];
      missingOptional: string[];
    };
    unsupportedDevice?: boolean;
  };
}
