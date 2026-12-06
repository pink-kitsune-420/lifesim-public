import type { Game, PanelBlock } from '@lifesim/engine';
import { voiceTableBeat, recordTableSpeech } from '@lifesim/bundled';
import { session } from './session.svelte';

type Lines = Extract<PanelBlock, { type: 'lines' }>;
export function deliverTableSpeech(g: Game, block: Lines): () => void {
  const beat = block.beat!,
    fallback = block.lines.at(-1)!.text;
  const controller = new AbortController();
  let elapsed = false,
    text: string | undefined;
  const minimum = setTimeout(() => {
    elapsed = true;
    deliver();
  }, beat.delay);
  const deadline = setTimeout(() => {
    text = fallback;
    deliver();
  }, 4500);
  function stop() {
    clearTimeout(minimum);
    clearTimeout(deadline);
    controller.abort();
  }
  function deliver() {
    if (controller.signal.aborted || !elapsed || !text) return;
    stop();
    if (session.game === g && !session.takenOver && recordTableSpeech(g, beat.key, text)) {
      session.version++;
      void session.save();
    }
  }
  void voiceTableBeat(g, beat, fallback, controller.signal).then(
    (value) => {
      text = value ?? fallback;
      deliver();
    },
    () => {
      text = fallback;
      deliver();
    },
  );
  return stop;
}
