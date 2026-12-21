declare module "libcurl.js" {
  export const libcurl: {
    load_wasm(url: string): Promise<void> | undefined;
    set_websocket(url: string): void;
    fetch: (url: string, init: RequestInit) => Promise<Response>;
  };
}

interface ImportMetaEnv {
  readonly VITE_MP_WISP_URL?: string;
}
