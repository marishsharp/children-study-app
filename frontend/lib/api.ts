import Constants from "expo-constants";

const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, string | undefined>;
const backendBase =
  extra.EXPO_PUBLIC_BACKEND_URL ??
  extra.EXPO_BACKEND_URL ??
  process.env.EXPO_PUBLIC_BACKEND_URL ??
  process.env.EXPO_BACKEND_URL ??
  "";

const normalizedBase = backendBase.endsWith("/")
  ? backendBase.slice(0, backendBase.length - 1)
  : backendBase;

export const API_BASE = `${normalizedBase}/api`;

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
    ...options,
  });

  if (!response.ok) {
    const body = await response.text();

    if (!body) {
      throw new Error("Request failed");
    }

    let message = body;
    try {
      const parsed = JSON.parse(body) as { detail?: string };
      if (typeof parsed.detail === "string" && parsed.detail.length > 0) {
        message = parsed.detail;
      }
    } catch {
      message = body;
    }

    throw new Error(message);
  }

  return (await response.json()) as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body) }),
};
