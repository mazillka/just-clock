import { definePlugin, routerHook } from "@decky/api";
import {
  PanelSection,
  PanelSectionRow,
  ToggleField,
  SliderField,
  DropdownItem,
  staticClasses,
  findModuleExport,
} from "@decky/ui";
import { useState, useEffect, useCallback, CSSProperties, FC } from "react";
import { FaClock } from "react-icons/fa";

const STORAGE_KEY = "just-clock-settings";
const GLOBAL_COMPONENT_NAME = "JustClockOverlay";

const POSITIONS = [
  { data: 0, label: "Top Right" },
  { data: 1, label: "Top Left" },
  { data: 2, label: "Top Center" },
  { data: 3, label: "Bottom Right" },
  { data: 4, label: "Bottom Left" },
  { data: 5, label: "Bottom Center" },
];

const COLORS = [
  { data: 0, label: "White" },
  { data: 1, label: "Green" },
  { data: 2, label: "Cyan" },
  { data: 3, label: "Orange" },
  { data: 4, label: "Red" },
  { data: 5, label: "Yellow" },
  { data: 6, label: "Magenta" },
  { data: 7, label: "Blue" },
];

const COLOR_VALUES = [
  "#ffffff", "#00ff00", "#00ffff", "#ff6600",
  "#ff0000", "#ffff00", "#ff00ff", "#6699ff",
];

interface ClockSettings {
  enabled: boolean;
  positionIdx: number;
  colorIdx: number;
  opacity: number;
  offsetX: number;
  offsetY: number;
  use24h: boolean;
  showSeconds: boolean;
  fontSize: number;
}

const DEFAULTS: ClockSettings = {
  enabled: true,
  positionIdx: 0,
  colorIdx: 0,
  opacity: 100,
  offsetX: 0,
  offsetY: 0,
  use24h: false,
  showSeconds: true,
  fontSize: 16,
};

function loadSettings(): ClockSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch (_e) { /* use defaults */ }
  return { ...DEFAULTS };
}

// Global components only re-render when the component count changes, so the
// overlay subscribes to this store instead of being re-registered on change.
let current: ClockSettings = loadSettings();
const listeners = new Set<(s: ClockSettings) => void>();

function updateSettings(next: ClockSettings) {
  current = next;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch (_e) { /* ignore */ }
  listeners.forEach(l => l(next));
}

function useSettings(): ClockSettings {
  const [s, setS] = useState(current);
  useEffect(() => {
    listeners.add(setS);
    return () => { listeners.delete(setS); };
  }, []);
  return s;
}

// Steam only composites its UI over a running game while something holds a
// minimum composition state; Notification lets input pass through to the game.
enum UIComposition { Hidden = 0, Notification = 1, Overlay = 2, Opaque = 3, OverlayKeyboard = 4 }
type UseUIComposition = (composition: UIComposition) => void;

const useUIComposition: UseUIComposition = (() => {
  try {
    const found = findModuleExport((e: any) =>
      typeof e === "function" &&
      e.toString().includes("AddMinimumCompositionStateRequest") &&
      e.toString().includes("ChangeMinimumCompositionStateRequest") &&
      e.toString().includes("RemoveMinimumCompositionStateRequest") &&
      !e.toString().includes("m_mapCompositionStateRequests")
    );
    if (typeof found === "function") return found as UseUIComposition;
  } catch (_e) { /* fall through */ }
  console.warn("[Just Clock] useUIComposition not found; clock may hide in-game");
  return () => {};
})();

const CompositionHolder: FC = () => {
  useUIComposition(UIComposition.Notification);
  return null;
};

function positionStyle(idx: number): CSSProperties {
  switch (idx) {
    case 1: return { top: 10, left: 10 };
    case 2: return { top: 10, left: "50%", transform: "translateX(-50%)" };
    case 3: return { bottom: 10, right: 10 };
    case 4: return { bottom: 10, left: 10 };
    case 5: return { bottom: 10, left: "50%", transform: "translateX(-50%)" };
    default: return { top: 10, right: 10 };
  }
}

function formatTime(use24h: boolean, showSeconds: boolean): string {
  const opts: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hour12: !use24h };
  if (showSeconds) opts.second = "2-digit";
  return new Date().toLocaleTimeString(undefined, opts);
}

const ClockOverlay: FC = () => {
  const s = useSettings();
  const [time, setTime] = useState(() => formatTime(s.use24h, s.showSeconds));

  useEffect(() => {
    if (!s.enabled) return;
    const tick = () => setTime(formatTime(s.use24h, s.showSeconds));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [s.enabled, s.use24h, s.showSeconds]);

  if (!s.enabled) return null;

  const style: CSSProperties = {
    position: "fixed",
    ...positionStyle(s.positionIdx),
    marginLeft: s.offsetX,
    marginTop: s.offsetY,
    zIndex: 7001,
    color: COLOR_VALUES[s.colorIdx] ?? "#ffffff",
    opacity: s.opacity / 100,
    fontSize: s.fontSize,
    fontFamily: "'Motiva Sans', sans-serif",
    fontWeight: "bold",
    pointerEvents: "none",
    textShadow: "1px 1px 3px rgba(0,0,0,0.9)",
    letterSpacing: 0.5,
  };

  return (
    <>
      <CompositionHolder />
      <div style={style}>{time}</div>
    </>
  );
};

const Content: FC = () => {
  const s = useSettings();

  const set = useCallback(<K extends keyof ClockSettings>(key: K, val: ClockSettings[K]) => {
    updateSettings({ ...current, [key]: val });
  }, []);

  return (
    <>
      <PanelSection title="Clock">
        <PanelSectionRow>
          <ToggleField label="Show Clock" checked={s.enabled} onChange={v => set("enabled", v)} />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField label="24-Hour Format" checked={s.use24h} onChange={v => set("use24h", v)} />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField label="Show Seconds" checked={s.showSeconds} onChange={v => set("showSeconds", v)} />
        </PanelSectionRow>
      </PanelSection>

      <PanelSection title="Appearance">
        <PanelSectionRow>
          <DropdownItem label="Position" rgOptions={POSITIONS} selectedOption={s.positionIdx} onChange={o => set("positionIdx", o.data)} />
        </PanelSectionRow>
        <PanelSectionRow>
          <DropdownItem label="Color" rgOptions={COLORS} selectedOption={s.colorIdx} onChange={o => set("colorIdx", o.data)} />
        </PanelSectionRow>
        <PanelSectionRow>
          <SliderField label="Brightness" value={s.opacity} min={10} max={100} step={10} onChange={v => set("opacity", v)} />
        </PanelSectionRow>
        <PanelSectionRow>
          <SliderField label="Font Size" value={s.fontSize} min={10} max={40} step={2} onChange={v => set("fontSize", v)} />
        </PanelSectionRow>
      </PanelSection>

      <PanelSection title="Offset">
        <PanelSectionRow>
          <SliderField label="X Offset" value={s.offsetX} min={-200} max={200} step={5} onChange={v => set("offsetX", v)} />
        </PanelSectionRow>
        <PanelSectionRow>
          <SliderField label="Y Offset" value={s.offsetY} min={-200} max={200} step={5} onChange={v => set("offsetY", v)} />
        </PanelSectionRow>
      </PanelSection>
    </>
  );
};

export default definePlugin(() => {
  routerHook.addGlobalComponent(GLOBAL_COMPONENT_NAME, ClockOverlay);

  return {
    name: "Just Clock",
    titleView: <div className={staticClasses.Title}>Just Clock</div>,
    content: <Content />,
    icon: <FaClock />,
    onDismount() {
      routerHook.removeGlobalComponent(GLOBAL_COMPONENT_NAME);
    },
  };
});
