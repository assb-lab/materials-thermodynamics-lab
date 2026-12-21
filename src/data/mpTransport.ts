export const MP_API_BASE = "https://api.materialsproject.org";
/** Same-origin path proxied by Vite dev and preview. */
export const MP_DEV_PROXY = "/mp-api";

export type MpFetch = (url: string, init: RequestInit) => Promise<Response>;

type MpTransport = { baseUrl: string; fetchFn?: MpFetch };

const wispUrl = import.meta.env?.VITE_MP_WISP_URL?.trim();

let wispReady: Promise<MpFetch> | undefined;

async function loadWispFetch(): Promise<MpFetch> {
  const relay = new URL(wispUrl ?? "");
  if (
    relay.protocol !== "wss:" ||
    relay.username ||
    relay.password ||
    relay.search ||
    relay.hash ||
    !relay.pathname.endsWith("/")
  ) {
    throw new Error("VITE_MP_WISP_URL must be a wss:// endpoint ending in /");
  }

  const [{ libcurl }, { default: wasmUrl }] = await Promise.all([
    import("libcurl.js"),
    import("libcurl.js/libcurl.wasm?url"),
  ]);
  await libcurl.load_wasm(wasmUrl);
  libcurl.set_websocket(relay.href);
  return libcurl.fetch;
}

const wispFetch: MpFetch = async (url, init) => {
  const timeout = AbortSignal.timeout(60_000);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  signal.throwIfAborted();
  wispReady ??= loadWispFetch().catch((error: unknown) => {
    wispReady = undefined;
    throw error;
  });
  const fetchMp = await wispReady;
  signal.throwIfAborted();
  try {
    // The API key is a custom header. Never forward it to a redirect target.
    return await fetchMp(url, { ...init, redirect: "error", signal });
  } catch (error) {
    signal.throwIfAborted();
    throw error;
  }
};

export function browserMpTransport(): MpTransport {
  if (import.meta.env.DEV) return { baseUrl: MP_DEV_PROXY };
  if (wispUrl) return { baseUrl: MP_API_BASE, fetchFn: wispFetch };
  // Vite preview serves the production build. A plain static server on localhost
  // may also serve it, so fall back to the API if /mp-api is absent.
  if (["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
    return {
      baseUrl: MP_DEV_PROXY,
      fetchFn: async (url, init) => {
        const response = await fetch(url, init);
        if (response.status !== 404) return response;
        return fetch(`${MP_API_BASE}${url.slice(MP_DEV_PROXY.length)}`, init);
      },
    };
  }
  return { baseUrl: MP_API_BASE };
}
