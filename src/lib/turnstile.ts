import { shallowRef } from "vue";
import { AppError } from "./errors";

/** Cloudflare Turnstile, used only when a site key is configured. */
interface Turnstile {
  render(
    element: HTMLElement,
    options: {
      sitekey: string;
      appearance: "interaction-only";
      theme: "light";
      size: "flexible";
      callback: (token: string) => void;
      "before-interactive-callback": () => void;
      "error-callback": () => void;
      "timeout-callback": () => void;
    },
  ): string;
  remove(id: string): void;
}

export const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;
let loading: Promise<Turnstile> | undefined;

export function loadTurnstile(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.onload = () => resolve((window as unknown as { turnstile: Turnstile }).turnstile);
    script.onerror = () => {
      loading = undefined;
      reject(new AppError("network"));
    };
    document.head.append(script);
  });
  return loading;
}

interface Check {
  pass: (token: string) => void;
  fail: (error: AppError) => void;
}

/** The check in progress. HumanCheck.vue runs it, and shows it only if the person must act. */
export const check = shallowRef<Check | null>(null);

export async function getCaptchaToken(): Promise<string | undefined> {
  if (!siteKey) return undefined;
  check.value?.fail(new AppError("check_failed"));
  try {
    return await new Promise<string>((pass, fail) => (check.value = { pass, fail }));
  } finally {
    check.value = null;
  }
}
