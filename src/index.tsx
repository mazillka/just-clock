import { definePlugin, routerHook, toaster } from "@decky/api";
import {
  PanelSection,
  PanelSectionRow,
  ToggleField,
  SliderField,
  DropdownItem,
  ButtonItem,
  TextField,
  Field,
  staticClasses,
  findModuleExport,
  Router,
  useQuickAccessVisible,
} from "@decky/ui";
import { useState, useEffect, useCallback, useRef, CSSProperties, FC } from "react";
import { FaClock, FaBell, FaTrash, FaChevronDown, FaChevronRight } from "react-icons/fa";

const STORAGE_KEY = "just-clock-settings";
const ALARMS_KEY = "just-clock-alarms";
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

const FONTS = [
  { data: 0, label: "Default" },
  { data: 1, label: "Monospace" },
  { data: 2, label: "Serif" },
  { data: 3, label: "Rounded" },
];

const FONT_VALUES = [
  "'Motiva Sans', sans-serif",
  "'Courier New', 'Consolas', monospace",
  "'Georgia', 'Times New Roman', serif",
  "'Arial Rounded MT Bold', 'Nunito', sans-serif",
];

const ALARM_DURATIONS = [
  { data: 5000, label: "5 seconds" },
  { data: 10000, label: "10 seconds" },
  { data: 15000, label: "15 seconds" },
  { data: 30000, label: "30 seconds" },
  { data: 60000, label: "60 seconds" },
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
  fontIdx: number;
  hideWhenQAM: boolean;
  onlyInGame: boolean;
  alarmDuration: number;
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
  fontIdx: 0,
  hideWhenQAM: false,
  onlyInGame: false,
  alarmDuration: 15000,
};

interface Alarm {
  id: string;
  time: string;
  label: string;
  enabled: boolean;
  fired: boolean;
  recurring: boolean;
}

function loadSettings(): ClockSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch (_e) { /* use defaults */ }
  return { ...DEFAULTS };
}

function loadAlarms(): Alarm[] {
  try {
    const raw = localStorage.getItem(ALARMS_KEY);
    if (raw) {
      return (JSON.parse(raw) as Alarm[]).map(a => ({
        ...a,
        recurring: a.recurring ?? true,
      }));
    }
  } catch (_e) { /* ignore */ }
  return [];
}

function saveAlarms(alarms: Alarm[]) {
  try { localStorage.setItem(ALARMS_KEY, JSON.stringify(alarms)); } catch (_e) { /* ignore */ }
}

let current: ClockSettings = loadSettings();
let currentAlarms: Alarm[] = loadAlarms();
const listeners = new Set<(s: ClockSettings) => void>();
const alarmListeners = new Set<(a: Alarm[]) => void>();

function updateSettings(next: ClockSettings) {
  current = next;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch (_e) { /* ignore */ }
  listeners.forEach(l => l(next));
}

function updateAlarms(next: Alarm[]) {
  currentAlarms = next;
  saveAlarms(next);
  alarmListeners.forEach(l => l(next));
}

function useSettings(): ClockSettings {
  const [s, setS] = useState(current);
  useEffect(() => { listeners.add(setS); return () => { listeners.delete(setS); }; }, []);
  return s;
}

function useAlarms(): Alarm[] {
  const [a, setA] = useState(currentAlarms);
  useEffect(() => { alarmListeners.add(setA); return () => { alarmListeners.delete(setA); }; }, []);
  return a;
}

enum UIComposition { Hidden = 0, Notification = 1 }
type UseUIComposition = (composition: UIComposition) => void;

const useUIComposition: UseUIComposition = (() => {
  try {
    const found = findModuleExport((e: unknown) =>
      typeof e === "function" &&
      (e as Function).toString().includes("AddMinimumCompositionStateRequest") &&
      (e as Function).toString().includes("RemoveMinimumCompositionStateRequest") &&
      !(e as Function).toString().includes("m_mapCompositionStateRequests")
    );
    if (typeof found === "function") return found as UseUIComposition;
  } catch (_e) { /* fall through */ }
  return () => {};
})();

const CompositionHolder: FC = () => {
  useUIComposition(UIComposition.Notification);
  return null;
};

function positionStyle(idx: number, offsetX: number, offsetY: number): CSSProperties {
  const base: CSSProperties = {};
  switch (idx) {
    case 0: base.top = 10 + offsetY; base.right = 10 - offsetX; break;
    case 1: base.top = 10 + offsetY; base.left = 10 + offsetX; break;
    case 2: base.top = 10 + offsetY; base.left = `calc(50% + ${offsetX}px)`; base.transform = "translateX(-50%)"; break;
    case 3: base.bottom = 10 - offsetY; base.right = 10 - offsetX; break;
    case 4: base.bottom = 10 - offsetY; base.left = 10 + offsetX; break;
    case 5: base.bottom = 10 - offsetY; base.left = `calc(50% + ${offsetX}px)`; base.transform = "translateX(-50%)"; break;
    default: base.top = 10 + offsetY; base.right = 10 - offsetX;
  }
  return base;
}

function formatTime(use24h: boolean, showSeconds: boolean): string {
  const opts: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hour12: !use24h };
  if (showSeconds) opts.second = "2-digit";
  return new Date().toLocaleTimeString(undefined, opts);
}

function currentHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

function padTwo(n: number): string {
  return String(n).padStart(2, "0");
}

function fireAlarmToast(alarm: Alarm) {
  toaster.toast({
    title: "Alarm",
    body: alarm.label || `Alarm: ${alarm.time}`,
    icon: <FaBell />,
    duration: current.alarmDuration,
    critical: true,
    playSound: true,
    showNewIndicator: true,
  });
}

const ClockOverlay: FC = () => {
  const s = useSettings();
  useAlarms();
  const qamVisible = useQuickAccessVisible();
  const [time, setTime] = useState(() => formatTime(s.use24h, s.showSeconds));
  const lastAlarmCheck = useRef("");

  const isGameRunning = !!Router?.MainRunningApp;
  const hidden = !s.enabled || (s.onlyInGame && !isGameRunning);
  const dimmed = s.hideWhenQAM && qamVisible;

  useEffect(() => {
    const tick = () => {
      setTime(formatTime(s.use24h, s.showSeconds));

      const hhmm = currentHHMM();
      if (hhmm !== lastAlarmCheck.current) {
        lastAlarmCheck.current = hhmm;
        currentAlarms.forEach(alarm => {
          if (alarm.enabled && !alarm.fired && alarm.time === hhmm) {
            alarm.fired = true;
            if (!alarm.recurring) {
              alarm.enabled = false;
            }
            saveAlarms([...currentAlarms]);
            alarmListeners.forEach(l => l([...currentAlarms]));
            fireAlarmToast(alarm);
          }
        });
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [s.use24h, s.showSeconds]);

  useEffect(() => {
    const checkReset = () => {
      if (currentHHMM() === "00:00") {
        updateAlarms(currentAlarms.map(a => ({ ...a, fired: false })));
      }
    };
    const id = setInterval(checkReset, 60000);
    return () => clearInterval(id);
  }, []);

  if (hidden) return null;

  const style: CSSProperties = {
    position: "fixed",
    ...positionStyle(s.positionIdx, s.offsetX, s.offsetY),
    zIndex: 2147483647,
    color: COLOR_VALUES[s.colorIdx] ?? "#ffffff",
    opacity: dimmed ? Math.min(s.opacity / 100, 0.15) : s.opacity / 100,
    transition: "opacity 0.3s ease",
    fontSize: s.fontSize,
    fontFamily: FONT_VALUES[s.fontIdx] ?? FONT_VALUES[0],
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

const AlarmItem: FC<{ alarm: Alarm; onRemove: () => void }> = ({ alarm, onRemove }) => {
  const desc = alarm.fired
    ? (alarm.recurring ? "Fired today" : "Fired (once)")
    : (alarm.recurring ? "Recurring" : "Once");

  return (
    <>
      <PanelSectionRow>
        <ToggleField
          label={`${alarm.time} ${alarm.label ? "- " + alarm.label : ""}`}
          description={desc}
          checked={alarm.enabled}
          onChange={v => {
            updateAlarms(currentAlarms.map(a =>
              a.id === alarm.id ? { ...a, enabled: v, fired: v ? a.fired : false } : a
            ));
          }}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ButtonItem layout="below" onClick={onRemove}>
          <FaTrash /> Delete
        </ButtonItem>
      </PanelSectionRow>
    </>
  );
};

const Section: FC<{ title: string; defaultOpen?: boolean; children: React.ReactNode }> = ({ title, defaultOpen = false, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <PanelSection>
      <PanelSectionRow>
        <ButtonItem layout="below" onClick={() => setOpen(!open)}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {open ? <FaChevronDown size={12} /> : <FaChevronRight size={12} />}
            <span style={{ fontWeight: "bold" }}>{title}</span>
          </div>
        </ButtonItem>
      </PanelSectionRow>
      {open && children}
    </PanelSection>
  );
};

const Content: FC = () => {
  const s = useSettings();
  const alarms = useAlarms();
  const [newHour, setNewHour] = useState(12);
  const [newMinute, setNewMinute] = useState(0);
  const [newLabel, setNewLabel] = useState("");
  const [newRecurring, setNewRecurring] = useState(true);

  const set = useCallback(<K extends keyof ClockSettings>(key: K, val: ClockSettings[K]) => {
    updateSettings({ ...current, [key]: val });
  }, []);

  const addAlarm = useCallback(() => {
    const time = `${padTwo(newHour)}:${padTwo(newMinute)}`;
    const alarm: Alarm = {
      id: Date.now().toString(),
      time,
      label: newLabel,
      enabled: true,
      fired: false,
      recurring: newRecurring,
    };
    updateAlarms([...currentAlarms, alarm]);
    setNewLabel("");
  }, [newHour, newMinute, newLabel, newRecurring]);

  const removeAlarm = useCallback((id: string) => {
    updateAlarms(currentAlarms.filter(a => a.id !== id));
  }, []);

  const clearAlarms = useCallback(() => {
    updateAlarms([]);
  }, []);

  const testAlarm = useCallback(() => {
    fireAlarmToast({ id: "test", time: currentHHMM(), label: "Test Alarm", enabled: true, fired: false, recurring: true });
  }, []);

  return (
    <>
      <Section title="Clock" defaultOpen={true}>
        <PanelSectionRow>
          <ToggleField label="Show Clock" checked={s.enabled} onChange={v => set("enabled", v)} />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField label="24-Hour Format" checked={s.use24h} onChange={v => set("use24h", v)} />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField label="Show Seconds" checked={s.showSeconds} onChange={v => set("showSeconds", v)} />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField label="Dim When Menu Open" description="Fade clock when Quick Access Menu is shown" checked={s.hideWhenQAM} onChange={v => set("hideWhenQAM", v)} />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField label="Only Show In-Game" description="Hide clock when not playing a game" checked={s.onlyInGame} onChange={v => set("onlyInGame", v)} />
        </PanelSectionRow>
      </Section>

      <Section title="Appearance">
        <PanelSectionRow>
          <DropdownItem label="Position" rgOptions={POSITIONS} selectedOption={s.positionIdx} onChange={o => set("positionIdx", o.data)} />
        </PanelSectionRow>
        <PanelSectionRow>
          <DropdownItem label="Color" rgOptions={COLORS} selectedOption={s.colorIdx} onChange={o => set("colorIdx", o.data)} />
        </PanelSectionRow>
        <PanelSectionRow>
          <DropdownItem label="Font" rgOptions={FONTS} selectedOption={s.fontIdx} onChange={o => set("fontIdx", o.data)} />
        </PanelSectionRow>
        <PanelSectionRow>
          <SliderField label="Brightness" value={s.opacity} min={10} max={100} step={10} onChange={v => set("opacity", v)} />
        </PanelSectionRow>
        <PanelSectionRow>
          <SliderField label="Font Size" value={s.fontSize} min={10} max={40} step={2} onChange={v => set("fontSize", v)} />
        </PanelSectionRow>
      </Section>

      <Section title="Offset">
        <PanelSectionRow>
          <SliderField label="X Offset" value={s.offsetX} min={-200} max={200} step={5} onChange={v => set("offsetX", v)} />
        </PanelSectionRow>
        <PanelSectionRow>
          <SliderField label="Y Offset" value={s.offsetY} min={-200} max={200} step={5} onChange={v => set("offsetY", v)} />
        </PanelSectionRow>
      </Section>

      <Section title={`Alarms (${alarms.length})`}>
        {alarms.map(a => (
          <AlarmItem key={a.id} alarm={a} onRemove={() => removeAlarm(a.id)} />
        ))}
        {alarms.length === 0 && (
          <PanelSectionRow>
            <Field label="No alarms set" focusable={false} />
          </PanelSectionRow>
        )}
      </Section>

      <Section title="New Alarm">
        <PanelSectionRow>
          <Field label="Time Preview" focusable={false}>
            <div style={{ fontSize: 20, fontWeight: "bold", textAlign: "center" }}>
              {padTwo(newHour)}:{padTwo(newMinute)}
            </div>
          </Field>
        </PanelSectionRow>
        <PanelSectionRow>
          <SliderField
            label="Hour"
            value={newHour}
            min={0}
            max={23}
            step={1}
            showValue={true}
            onChange={v => setNewHour(v)}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <SliderField
            label="Minute"
            value={newMinute}
            min={0}
            max={59}
            step={1}
            showValue={true}
            onChange={v => setNewMinute(v)}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <TextField label="Label (optional)" value={newLabel} onChange={e => setNewLabel(e.target.value)} />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Recurring"
            description={newRecurring ? "Repeats daily" : "Fires once then disables"}
            checked={newRecurring}
            onChange={v => setNewRecurring(v)}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem layout="below" onClick={addAlarm}>
            <FaBell /> Add Alarm
          </ButtonItem>
        </PanelSectionRow>
      </Section>

      <Section title="Notification">
        <PanelSectionRow>
          <DropdownItem label="Duration" rgOptions={ALARM_DURATIONS} selectedOption={s.alarmDuration} onChange={o => set("alarmDuration", o.data)} />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem layout="below" onClick={testAlarm}>
            <FaBell /> Test Notification
          </ButtonItem>
        </PanelSectionRow>
        {alarms.length > 0 && (
          <PanelSectionRow>
            <ButtonItem layout="below" onClick={clearAlarms}>
              <FaTrash /> Clear All Alarms
            </ButtonItem>
          </PanelSectionRow>
        )}
      </Section>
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
