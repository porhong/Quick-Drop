/** Cloudflare Turnstile, used only when a site key is configured. */
interface Turnstile {
  render(
    element: HTMLElement,
    options: {
      sitekey: string;
      appearance: "interaction-only";
      callback: (token: string) => void;
      "error-callback": () => void;
    },
  ): string;
  remove(id: string): void;
}

const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;
let loading: Promise<Turnstile> | undefined;

function load(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.onload = () => resolve((window as unknown as { turnstile: Turnstile }).turnstile);
    script.onerror = () => {
      loading = undefined;
      reject(new Error("turnstile unavailable"));
    };
    document.head.append(script);
  });
  return loading;
}

export async function getCaptchaToken(): Promise<string | undefined> {
  if (!siteKey) return undefined;
  const turnstile = await load();
  const holder = document.createElement("div");
  holder.style.cssText = "position:fixed;bottom:1rem;left:50%;transform:translateX(-50%);z-index:100";
  document.body.append(holder);
  let widget: string | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      widget = turnstile.render(holder, {
        sitekey: siteKey,
        appearance: "interaction-only",
        callback: resolve,
        "error-callback": () => reject(new Error("turnstile failed")),
      });
    });
  } finally {
    if (widget) turnstile.remove(widget);
    holder.remove();
  }
}
