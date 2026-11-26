import { useEffect, useRef, useState } from "react";

// The output stays visible for the last 2.64 seconds of each eight-second pass.
const boundaries = [0, 1340, 2680, 4020, 5360, 8000];
const cycleLength = boundaries[boundaries.length - 1];
const lastLayer = boundaries.length - 2;

export function useLayerPlayback(empty: boolean) {
  const [media] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)"));
  const [reduced, setReduced] = useState(media.matches);
  const [playing, setPlaying] = useState(!media.matches);
  const [visible, setVisible] = useState(() => !document.hidden);
  const [position, setPosition] = useState({ layer: media.matches ? lastLayer : 0, sequence: 0 });
  const bookmark = useRef({ sequence: 0, spent: 0 });
  const layer = position.layer;
  const duration = boundaries[layer + 1] - boundaries[layer];
  const running = playing && visible && !empty;

  function seek(layer: number) {
    setPosition(previous => ({ layer, sequence: previous.sequence + 1 }));
  }

  useEffect(() => {
    function visibilityChanged() { setVisible(!document.hidden); }
    function preferenceChanged() {
      setReduced(media.matches);
      if (media.matches) {
        setPlaying(false);
        seek(lastLayer);
      }
    }
    document.addEventListener("visibilitychange", visibilityChanged);
    media.addEventListener("change", preferenceChanged);
    return () => {
      document.removeEventListener("visibilitychange", visibilityChanged);
      media.removeEventListener("change", preferenceChanged);
    };
  }, [media]);

  useEffect(() => {
    if (!running) return;
    const spent = bookmark.current.sequence === position.sequence ? bookmark.current.spent : 0;
    const started = performance.now();
    const timeout = window.setTimeout(() => seek((layer + 1) % (lastLayer + 1)), duration - spent);
    return () => {
      window.clearTimeout(timeout);
      bookmark.current = { sequence: position.sequence, spent: spent + performance.now() - started };
    };
  }, [position.sequence, layer, duration, running]);

  return {
    layer, sequence: position.sequence, playing, running, reduced, duration,
    progressFrom: boundaries[layer] / cycleLength,
    progressTo: boundaries[layer + 1] / cycleLength,
    selectLayer(next: number) { setPlaying(false); seek(next); },
    togglePlaying() { setPlaying(value => !value); },
    inputChanged(isEmpty: boolean) { seek(playing || isEmpty ? 0 : layer); },
  };
}
