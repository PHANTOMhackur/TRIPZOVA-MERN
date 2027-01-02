import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import './date-time-picker.css'

/*
  Drop-in replacement for <Field type="datetime-local">.
  value / min are local "YYYY-MM-DDTHH:mm" strings, and onChange receives
  { target: { value } }, so the existing handlers keep working unchanged.
  Without onChange it keeps its own value and submits it under `name`.
  dateOnly: "YYYY-MM-DD" with no time. past: earlier days allowed, any minute.
*/
const STEP = 30; // minutes between time slots
const WEEK = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString("en-IN", { month: "long" }));
const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => {
  // A bare date would be read as UTC; keep it a local day.
  const d = s ? new Date(s.length === 10 ? s + "T00:00" : s) : null;
  return d && Number.isFinite(+d) ? d : null;
};
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const SLOTS = Array.from({ length: (24 * 60) / STEP }, (_, i) => {
  const m = i * STEP;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
});
const label12 = (t) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "AM" : "PM"}`;
};

export default function DateTimePicker({ title, name, id: fieldId, describedBy, value: given, min, onChange, required = true, dateOnly = false, past = false }) {
  const id = useId();
  const dialog = useRef(null);
  const grid = useRef(null);
  const slots = useRef(null);
  const moveFocus = useRef(false);
  const [own, setOwn] = useState("");
  const value = onChange ? given : own;
  const emit = (next) => (onChange ? onChange({ target: { value: next } }) : setOwn(next));
  const field = useRef(null);
  useEffect(() => {
    const form = field.current?.form;
    const clear = () => setOwn("");
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);
  const selected = parse(value);
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState("");
  const [time, setTime] = useState("");
  const [cursor, setCursor] = useState(() => new Date()); // keyboard-focused day

  const minDate = parse(min) || (past ? new Date(2000, 0, 1) : new Date());
  const minDay = dayKey(minDate);
  const slotOff = (d, t) => !!d && +new Date(`${d}T${t}`) < +minDate;

  function show() {
    const start =
      selected && selected >= minDate ? selected : past ? new Date() : new Date(+minDate + 60 * 60e3);
    const t = `${pad(start.getHours())}:${pad(start.getMinutes())}`;
    // Round an unset time up to the next slot; keep a time that is already chosen.
    const next = selected && selected >= minDate ? t : past ? SLOTS.findLast((s) => s <= t) : SLOTS.find((s) => s >= t);
    const d = next ? start : addDays(start, 1);
    setDay(dayKey(d));
    setTime(next || SLOTS[0]);
    setCursor(d);
    setOpen(true);
  }

  useEffect(() => {
    const el = dialog.current;
    if (!open || !el) return;
    if (!el.open) el.showModal();
    grid.current?.querySelector('[tabindex="0"]')?.focus();
    const on = slots.current?.querySelector('[aria-pressed="true"]');
    if (on) {
      // A column on wide screens, a sideways strip on phones.
      const box = slots.current.getBoundingClientRect(), at = on.getBoundingClientRect();
      slots.current.scrollTop += at.top - box.top - 60;
      slots.current.scrollLeft += at.left - box.left - 60;
    }
  }, [open]);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    grid.current?.querySelector('[tabindex="0"]')?.focus();
  }, [cursor]);

  const days = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const lead = (first.getDay() + 6) % 7;
    const count = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    return [
      ...Array(lead).fill(null),
      ...Array.from({ length: count }, (_, i) => addDays(first, i)),
    ];
  }, [cursor]);

  const today = dayKey(new Date());
  const atFirstMonth = dayKey(cursor).slice(0, 7) <= minDay.slice(0, 7);

  function goTo(d) {
    setCursor(dayKey(d) < minDay ? minDate : d);
  }
  function month(n) {
    const last = new Date(cursor.getFullYear(), cursor.getMonth() + n + 1, 0).getDate();
    goTo(new Date(cursor.getFullYear(), cursor.getMonth() + n, Math.min(cursor.getDate(), last)));
  }
  function pick(d) {
    const key = dayKey(d);
    setDay(key);
    setCursor(d);
    if (slotOff(key, time)) setTime(SLOTS.find((t) => !slotOff(key, t)) || "");
  }
  function keys(e) {
    const n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!n && e.key !== "PageUp" && e.key !== "PageDown") return;
    e.preventDefault();
    moveFocus.current = true;
    if (n) goTo(addDays(cursor, n));
    else month(e.key === "PageUp" ? -1 : 1);
  }
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: 16 }, (_, i) => thisYear - (past ? 5 : 0) + i);
  if (!years.includes(cursor.getFullYear())) years.push(cursor.getFullYear());
  function jump(y, m) {
    goTo(new Date(y, m, Math.min(cursor.getDate(), new Date(y, m + 1, 0).getDate())));
  }
  const ready = !!day && (dateOnly || (!!time && !slotOff(day, time)));
  // Closing the dialog itself gives focus back to the box that opened it.
  const close = () => dialog.current?.close();
  const quick = [0, 1, 2].map((n) => addDays(new Date(), past ? -n : n)).filter((d) => dayKey(d) >= minDay);
  const quickName = (d) => dayKey(d) === today ? "Today" : Math.round((+addDays(d, 0) - +addDays(new Date(), 0)) / 864e5) === 1 ? "Tomorrow" : dayKey(d) === dayKey(addDays(new Date(), -1)) ? "Yesterday" : d.toLocaleDateString("en-IN", { weekday: "long" });
  function confirm() {
    if (!ready) return;
    emit(dateOnly ? day : `${day}T${time}`);
    close();
  }

  const shown = selected
    ? selected.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }) +
      (dateOnly || selected.getFullYear() !== thisYear ? " " + selected.getFullYear() : "") +
      (dateOnly ? "" : ", " + label12(`${pad(selected.getHours())}:${pad(selected.getMinutes())}`))
    : dateOnly ? "Choose date" : "Choose date & time";

  return (
    <div className="tzdp-field">
      <span className="tzdp-label" aria-hidden="true">{title}</span>
      <div className="tzdp-wrap">
        <button
          type="button"
          className={"tzdp-trigger" + (selected ? "" : " is-empty")}
          id={fieldId}
          aria-describedby={describedBy}
          aria-haspopup="dialog"
          aria-label={`${title}: ${shown}`}
          onClick={show}
        >
          <span>{shown}</span>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="3" />
            <path d="M8 2v4M16 2v4M3 10h18" />
          </svg>
        </button>
        {/* Carries the value in forms and keeps the required check working. */}
        <input
          ref={field}
          className="tzdp-native"
          tabIndex={-1}
          aria-hidden="true"
          aria-label={title}
          name={name}
          autoComplete="off"
          required={required}
          value={value || ""}
          onChange={(e) => (!e.target.value || parse(e.target.value)) && emit(e.target.value)}
          onInvalid={(e) => {
            // Missing date: open the calendar rather than the browser's warning bubble.
            e.preventDefault();
            if (e.target.form?.querySelector("input:invalid,select:invalid,textarea:invalid") === e.target) show();
          }}
        />
      </div>

      {open &&
        createPortal(
          <dialog
            ref={dialog}
            className="tzdp"
            aria-labelledby={id + "-t"}
            // React passes portal events up to a surrounding dialog; keep Escape here.
            onCancel={(e) => e.stopPropagation()}
            onClose={(e) => { e.stopPropagation(); setOpen(false); }}
            onClick={(e) => e.target === dialog.current && close()}
          >
            <div className="tzdp-body">
              <header className="tzdp-head">
                <strong id={id + "-t"}>{title}</strong>
                <button type="button" aria-label="Close" onClick={close}>×</button>
              </header>
              <div className="tzdp-quick">
                {quick.map((d) => (
                  <button key={dayKey(d)} type="button" aria-pressed={dayKey(d) === day} onClick={() => pick(d)}>{quickName(d)}</button>
                ))}
              </div>
              <div className={"tzdp-panes" + (dateOnly ? " is-date" : "")}>
                <section>
                  <div className="tzdp-month">
                    <button type="button" aria-label="Previous month" disabled={atFirstMonth} onClick={() => month(-1)}>‹</button>
                    <span className="tzdp-jump">
                      <select aria-label="Month" value={cursor.getMonth()} onChange={(e) => jump(cursor.getFullYear(), +e.target.value)}>
                        {MONTHS.map((m, i) => (
                          <option key={m} value={i} disabled={`${cursor.getFullYear()}-${pad(i + 1)}` < minDay.slice(0, 7)}>{m}</option>
                        ))}
                      </select>
                      <select aria-label="Year" value={cursor.getFullYear()} onChange={(e) => jump(+e.target.value, cursor.getMonth())}>
                        {years.map((y) => <option key={y} value={y} disabled={y < +minDay.slice(0, 4)}>{y}</option>)}
                      </select>
                    </span>
                    <button type="button" aria-label="Next month" onClick={() => month(1)}>›</button>
                  </div>
                  <div className="tzdp-grid tzdp-week" aria-hidden="true">
                    {WEEK.map((d) => <span key={d}>{d}</span>)}
                  </div>
                  <div className="tzdp-grid" ref={grid} onKeyDown={keys}>
                    {days.map((d, i) => {
                      if (!d) return <span key={"x" + i} />;
                      const k = dayKey(d);
                      return (
                        <button
                          key={k}
                          type="button"
                          className={"tzdp-day" + (k === today ? " is-today" : "")}
                          aria-pressed={k === day}
                          aria-label={d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                          tabIndex={k === dayKey(cursor) ? 0 : -1}
                          disabled={k < minDay}
                          onClick={() => pick(d)}
                        >
                          {d.getDate()}
                        </button>
                      );
                    })}
                  </div>
                </section>
                {!dateOnly && <section className="tzdp-times">
                  <b>Time</b>
                  <div className="tzdp-slots" ref={slots}>
                    {(SLOTS.includes(time) || !time ? SLOTS : [...SLOTS, time].sort()).map((t) => (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={t === time}
                        disabled={slotOff(day, t)}
                        onClick={() => setTime(t)}
                      >
                        {label12(t)}
                      </button>
                    ))}
                  </div>
                  {past && time && (
                    <select aria-label="Minutes" value={time.slice(3)} onChange={(e) => setTime(time.slice(0, 3) + e.target.value)}>
                      {Array.from({ length: 60 }, (_, i) => pad(i)).map((m) => <option key={m} value={m}>{label12(time.slice(0, 3) + m)}</option>)}
                    </select>
                  )}
                </section>}
              </div>
              <footer className="tzdp-foot">
                {!required && value && <button type="button" className="tzdp-clear" onClick={() => { emit(""); close(); }}>Clear</button>}
                <button type="button" className="tzdp-done" disabled={!ready} onClick={confirm}>
                  {ready
                    ? "Set " +
                      new Date(`${day}T00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }) +
                      (dateOnly ? "" : ", " + label12(time))
                    : day ? "Choose a time" : "Choose a day"}
                </button>
              </footer>
            </div>
          </dialog>,
          document.body,
        )}
    </div>
  );
}
