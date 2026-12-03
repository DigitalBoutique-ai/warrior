import { keyName } from './howto';

export const FIGHT_REPLAY_KEY = 'KeyR';

export class JourneyHud {
  private readonly root = document.createElement('aside');
  private readonly title = document.createElement('strong');
  private readonly instruction = document.createElement('p');
  private readonly controls = document.createElement('p');
  private readonly replay = document.createElement('button');
  private readonly retry = document.createElement('button');
  private readonly meter = document.createElement('progress');

  constructor(toggleReplay: () => void, retryTravel: () => void) {
    this.root.id = 'journey-hud';
    this.root.hidden = true;
    this.replay.type = 'button';
    this.replay.className = 'btn';
    this.replay.addEventListener('click', () => {
      this.releaseReplayFocus();
      toggleReplay();
    });
    this.retry.type = 'button';
    this.retry.className = 'btn';
    this.retry.addEventListener('click', () => {
      this.retry.blur();
      retryTravel();
    });
    this.meter.max = 1;
    this.meter.setAttribute('aria-label', 'Fight replay progress');
    this.root.append(this.title, this.instruction, this.controls, this.replay, this.retry, this.meter);
    document.body.appendChild(this.root);
  }

  draw(options: {
    shown: boolean;
    title: string;
    instruction: string;
    controls?: string;
    replayReady: boolean;
    canRetry?: boolean;
    progress?: number;
    hands: 'keys' | 'pad' | 'touch';
  }): void {
    const { shown, title, instruction, controls, replayReady, canRetry, progress, hands } = options;
    this.root.hidden = !shown;
    if (!shown) return;
    const playing = progress !== undefined;
    this.root.classList.toggle('replaying', playing);
    this.setText(this.title, title);
    this.setText(this.instruction, instruction);
    this.controls.hidden = !controls;
    if (controls) this.setText(this.controls, controls);
    this.replay.hidden = !replayReady && !playing;
    this.setText(this.replay, playing ? 'Return to game' : `Replay fight${hands === 'keys' ? ` · ${keyName(FIGHT_REPLAY_KEY)}` : hands === 'pad' ? ' · LB' : ''}`);
    this.retry.hidden = !canRetry;
    if (canRetry) this.setText(this.retry, `Retry${hands === 'keys' ? ' · Enter' : hands === 'pad' ? ' · A' : ''}`);
    this.meter.hidden = !playing;
    if (playing) this.meter.value = progress;
  }

  releaseReplayFocus(): void {
    if (document.activeElement === this.replay) this.replay.blur();
  }

  private setText(element: HTMLElement, text: string): void {
    if (element.textContent !== text) element.textContent = text;
  }
}
