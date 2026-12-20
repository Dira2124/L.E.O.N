export type LeonChatTurn = {
  role: 'user' | 'assistant'
  content: string
}

type ChatResponse = {
  reply: string
  model: string
}

export class LeonApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
    this.name = 'LeonApiError'
  }
}

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL?.trim() || 'https://l-e-o-n.onrender.com')
  .replace(/\/+$/, '')

export async function sendLeonMessage(
  message: string,
  history: LeonChatTurn[],
  accessToken: string,
): Promise<ChatResponse> {
  let response: Response
  try {
    response = await fetch(`${apiBaseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ message, history }),
    })
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Unknown network error'
    throw new LeonApiError(
      `Could not reach LEON at ${apiBaseUrl}. Browser network error: ${reason}`,
      0,
    )
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new LeonApiError('LEON returned an unreadable response. Please try again.', response.status)
  }

  if (!response.ok) {
    const detail = typeof payload === 'object' && payload !== null && 'detail' in payload
      ? payload.detail
      : null
    const message = response.status === 401
      ? 'Your sign-in session has expired or is no longer valid. Sign in again to continue.'
      : typeof detail === 'string'
        ? detail
        : 'LEON could not complete that request. Please try again.'
    throw new LeonApiError(message, response.status)
  }

  if (
    typeof payload !== 'object'
    || payload === null
    || !('reply' in payload)
    || typeof payload.reply !== 'string'
    || !('model' in payload)
    || typeof payload.model !== 'string'
  ) {
    throw new LeonApiError('LEON returned an invalid response. Please try again.', response.status)
  }

  return { reply: payload.reply, model: payload.model }
}
