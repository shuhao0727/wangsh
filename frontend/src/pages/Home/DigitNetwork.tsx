import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import "./DigitNetwork.css";
import { BrainCircuit, ChevronDown, Eraser, Pause, PenLine, Play } from "lucide-react";
import { useWoodlandPreferences } from "@/features/woodland/preferences";
import { WoodlandSoundFX } from "@/features/woodland/soundFx";
import {
  examples,
  hasMiddleStroke,
  inferDigit,
  labels,
  layerNames,
  presets,
  toggleMiddleStroke,
} from "./digitModel";
import { NetworkDiagram } from "./NetworkDiagram";
import { useLayerPlayback } from "./useLayerPlayback";

export function DigitNetwork() {
  const titleId = useId();
  const [pixels, setPixels] = useState(presets[0]);
  const { soundEnabled } = useWoodlandPreferences();
  const soundRef = useRef<WoodlandSoundFX | null>(null);
  const result = useMemo(() => inferDigit(pixels), [pixels]);
  const empty = result.prediction === null;
  const playback = useLayerPlayback(empty);
  const layer = empty ? 0 : playback.layer;
  const litCount = pixels.filter(Boolean).length;
  const middleLit = hasMiddleStroke(pixels);

  useEffect(() => {
    const fx = new WoodlandSoundFX(soundEnabled);
    soundRef.current = fx;
    return () => {
      fx.dispose();
      soundRef.current = null;
    };
  }, [soundEnabled]);

  const messages = [
    `输入层读取 ${litCount} 个亮格与其余暗格，共 35 个输入值。`,
    "隐藏层一的 10 个神经元用不同的权重读取同一组像素。",
    "隐藏层二把上一层的 10 个激活值重新组合为 8 个。",
    "隐藏层三把 8 个激活值组合为 6 个，送往输出层。",
    `网络预测为 ${result.prediction}，它在三个候选数字中得分最高。`,
  ];
  let mode = "已暂停";
  if (empty) mode = "等待输入";
  else if (playback.playing) mode = playback.reduced ? "分步循环 · 减少动态" : "自动循环 · 8 秒 / 轮";
  const statusState = empty ? "idle" : playback.running ? "running" : "paused";

  function edit(next: number[], playTone: "tick" | "milestone" | "none" = "tick") {
    const isNextEmpty = !next.some(Boolean);
    setPixels(next);
    playback.inputChanged(isNextEmpty);
    if (!soundEnabled || playTone === "none") return;
    if (playTone === "milestone" && !isNextEmpty) {
      soundRef.current?.playMilestone();
    } else {
      soundRef.current?.playSoftTick();
    }
  }

  function handleSelectLayer(index: number) {
    playback.selectLayer(index);
    if (!soundEnabled || empty) return;
    if (index === layerNames.length - 1) {
      soundRef.current?.playMilestone();
    } else {
      soundRef.current?.playSoftTick();
    }
  }

  return (
    <section className="home-digit" aria-labelledby={titleId}>
      <div
        className="hd-lab"
        style={{
          "--hd-duration": `${playback.duration}ms`,
          "--hd-play": playback.running ? "running" : "paused",
          "--hd-from": empty ? 0 : playback.progressFrom,
          "--hd-to": empty ? 0 : playback.progressTo,
        } as CSSProperties}
      >
        <header className="hd-head">
          <div className="hd-head-title">
            <span className="hd-head-badge" aria-hidden="true">
              <BrainCircuit className="hd-head-badge-icon" strokeWidth={1.85} />
            </span>
            <h2 id={titleId}>神经网络怎样认出数字？</h2>
          </div>
          <div className="hd-tools">
            <span className="hd-tools-label">样例</span>
            <div className="hd-presets" role="group" aria-label="选择输入样例">
              {labels.map((digit, index) => (
                <button
                  type="button"
                  key={digit}
                  aria-pressed={pixels.every((value, i) => presets[index][i] === value)}
                  onClick={() => edit(presets[index], layer === 4 && !playback.playing ? "milestone" : "tick")}
                >
                  {digit}
                </button>
              ))}
            </div>
            <button
              className="hd-control"
              type="button"
              onClick={() =>
                edit(
                  toggleMiddleStroke(pixels),
                  layer === 4 && !playback.playing ? "milestone" : "tick",
                )
              }
            >
              {middleLit ? (
                <Eraser className="hd-control-icon" aria-hidden="true" />
              ) : (
                <PenLine className="hd-control-icon" aria-hidden="true" />
              )}
              {middleLit ? "擦去中间横" : "添一横"}
            </button>
          </div>
        </header>

        <NetworkDiagram
          result={result}
          layer={layer}
          running={playback.running}
          reduced={playback.reduced}
          onToggle={index => edit(pixels.map((value, i) => (i === index ? 1 - value : value)))}
          onPaint={(index, nextValue) =>
            edit(pixels.map((value, i) => (i === index ? nextValue : value)))
          }
        />

        <div className="hd-foot">
          <div className="hd-controls">
            <div className="hd-steps" role="group" aria-label="暂停在指定层">
              {layerNames.map((name, index) => (
                <button
                  type="button"
                  key={name}
                  aria-pressed={layer === index}
                  disabled={empty}
                  onClick={() => handleSelectLayer(index)}
                >
                  <span className="hd-step-num" aria-hidden="true">{index + 1}</span>
                  {name}
                </button>
              ))}
            </div>
            <div className="hd-loop">
              <span className="hd-mode" data-state={statusState}>
                <i className="hd-mode-dot" aria-hidden="true" />
                <small>{mode}</small>
              </span>
              <span className="hd-rail" aria-hidden="true">
                <i key={playback.sequence} />
              </span>
              <button
                type="button"
                className="hd-control hd-control--sm"
                disabled={empty}
                onClick={playback.togglePlaying}
              >
                {playback.playing && !empty ? (
                  <Pause className="hd-control-icon" aria-hidden="true" />
                ) : (
                  <Play className="hd-control-icon" aria-hidden="true" />
                )}
                {playback.playing && !empty ? "暂停循环" : "继续循环"}
              </button>
            </div>
          </div>

          <div className="hd-summary-row">
            <p
              key={`${layer}-${result.prediction ?? "empty"}`}
              className="hd-caption"
              aria-live={playback.playing && !empty ? "off" : "polite"}
            >
              {empty ? "输入为空。点亮一个像素，或选择上方的数字样例。" : messages[layer]}
            </p>

            <details className="hd-notes">
              <summary>
                <span>为什么要经过三层？</span>
                <ChevronDown className="hd-notes-chevron" aria-hidden="true" />
              </summary>
              <div className="hd-notes-grid">
                <p>
                  <strong>逐层组合</strong>
                  每一层用自己的权重、偏置和非线性激活函数组合上一层的值。节点越亮，激活值越大。图中只画出每个节点贡献绝对值最大的几条入线。
                </p>
                <p>
                  <strong>比较候选数字</strong>
                  输出层把最后的 6 个值换算成 0、1、8 的相对分数。固定权重来自{" "}
                  <span className="hd-num">{examples}</span> 个带标签的合成像素样本，本页在浏览器内完成推断。
                </p>
              </div>
            </details>
          </div>
        </div>
      </div>
    </section>
  );
}
