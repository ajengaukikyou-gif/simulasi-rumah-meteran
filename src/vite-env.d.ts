/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_AFFILIATE_PROFILE?: string;
  readonly VITE_UMAMI_WEBSITE_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
