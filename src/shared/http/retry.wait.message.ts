// The page's words for a 429: how long the visitor waits, in whole minutes rounded up from the
// Retry-After the API sent (docs/rate-limiting.md, What a refused client receives).

const SECONDS_PER_MINUTE = 60;
const LIMIT_REACHED = "Você atingiu o limite de simulações desta demonstração.";
const UNKNOWN_WAIT = "Tente de novo em alguns minutos.";

function describeRetryWait(retryAfterSeconds?: number) {
  if (retryAfterSeconds === undefined) {
    const unknownWaitMessage = `${LIMIT_REACHED} ${UNKNOWN_WAIT}`;
    return unknownWaitMessage;
  }

  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / SECONDS_PER_MINUTE));
  const minuteUnit = minutes === 1 ? "minuto" : "minutos";
  const message = `${LIMIT_REACHED} Tente de novo em ${minutes} ${minuteUnit}.`;
  return message;
}

export { describeRetryWait };
