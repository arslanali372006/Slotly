/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_AUTH_URL: string
  readonly VITE_BOOKING_URL: string
  readonly VITE_BILLING_URL: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
