type MetronomeWorkerInMessage = { type: 'start'; intervalMs: number } | { type: 'stop' };
type MetronomeWorkerOutMessage = { type: 'tick' };

let intervalId: ReturnType<typeof setInterval> | null = null;

const clearTimer = (): void => {
  if (intervalId !== null) {
    clearInterval(intervalId);
    intervalId = null;
  }
};

self.addEventListener('message', (event: MessageEvent<MetronomeWorkerInMessage>) => {
  const message = event.data;
  if (!message) return;

  if (message.type === 'start') {
    clearTimer();
    const intervalMs = Math.max(1, message.intervalMs);
    intervalId = setInterval(() => {
      const tickMessage: MetronomeWorkerOutMessage = { type: 'tick' };
      self.postMessage(tickMessage);
    }, intervalMs);
    return;
  }

  if (message.type === 'stop') {
    clearTimer();
  }
});
