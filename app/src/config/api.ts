export const API_BASE_URL = 'http://192.168.3.6:3333';

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const message = errorData?.message ?? 'Erro ao comunicar com o servidor';
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}
