export function startTrackLoad(
  audio: HTMLAudioElement,
  source: (signal: AbortSignal) => Promise<string | Blob>,
  onPlaying: (playing: boolean) => void,
  onError: (error: unknown) => void,
) {
  const controller = new AbortController();
  let objectUrl: string | undefined;
  onPlaying(false);
  void (async () => {
    try {
      const value = await source(controller.signal);
      if (controller.signal.aborted) return;
      if (typeof value !== "string") objectUrl = URL.createObjectURL(value);
      audio.src = typeof value === "string" ? value : objectUrl!;
      audio.load();
      try {
        await audio.play();
        if (!controller.signal.aborted) onPlaying(true);
      } catch {
        if (!controller.signal.aborted) onPlaying(false);
      }
    } catch (error) {
      if (!controller.signal.aborted) onError(error);
    }
  })();
  return () => {
    if (controller.signal.aborted) return;
    controller.abort();
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  };
}
