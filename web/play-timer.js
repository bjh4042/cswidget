export function listenTimer(seconds, now = () => performance.now()) {
  let accumulated = 0;
  let started = null;
  return {
    setPlaying(playing) {
      if (playing && started === null) started = now();
      if (!playing && started !== null) {
        accumulated += now() - started;
        started = null;
      }
    },
    remaining() {
      return Math.max(0,seconds - (accumulated + (started === null ? 0 : now() - started)) / 1000);
    }
  };
}
