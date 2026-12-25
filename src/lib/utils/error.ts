/** The first message of a tRPC input validation error, which is sent as JSON. */
const validationMessage = (message: string): string | null => {
  if (!message.startsWith('[')) return null;
  try {
    const [issue] = JSON.parse(message) as { message?: unknown }[];
    return typeof issue?.message === 'string' ? issue.message : null;
  } catch {
    return null;
  }
};

/**
 * Extract a human-readable error message from an unknown error value.
 * Handles tRPC error shapes, plain Error instances, and plain strings.
 */
export const getErrorText = (error: unknown): string => {
  if (!error || typeof error !== 'object') {
    return typeof error === 'string' ? error : '';
  }

  const candidate = error as {
    message?: string;
    data?: { code?: string };
    shape?: { message?: string };
    cause?: { message?: string };
  };

  return (
    (candidate.message && validationMessage(candidate.message)) ||
    candidate.message ||
    candidate.shape?.message ||
    candidate.cause?.message ||
    candidate.data?.code ||
    ''
  );
};
