import {
  useRef,
  useState,
  useId,
  type ReactNode,
  type ReactElement,
  type RefObject,
  type ComponentProps,
} from "react";
import * as Tooltip from "@radix-ui/react-tooltip";
import * as Popover from "@radix-ui/react-popover";
import * as Select from "@radix-ui/react-select";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Bold,
  Check,
  ChevronDown,
  ChevronUp,
  Italic,
  Palette,
  Paintbrush,
  Search,
  Strikethrough,
  Underline,
  X,
} from "lucide-react";
import { Item, materials, releaseOf } from "../preview/Item";
import { colors } from "../preview/Text";
import { materialKey, titleCase } from "../templates";

export function Tip({
  children,
  text,
  side = "top",
}: {
  children: ReactElement;
  text: string;
  side?: "top" | "right" | "bottom" | "left";
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        asChild
        onFocus={(event) => {
          if (!event.currentTarget.matches(":focus-visible")) event.preventDefault();
        }}
      >
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tip" side={side} sideOffset={6} collisionPadding={8}>
          {text}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
export function IconButton({
  label,
  children,
  className = "",
  ...props
}: ComponentProps<"button"> & { label: string }) {
  return (
    <Tip text={label}>
      <button type="button" className={"icon-button " + className} aria-label={label} {...props}>
        {children}
      </button>
    </Tip>
  );
}
export function Modal({
  name,
  description,
  children,
  close,
  wide = false,
  className = "",
  busy = false,
}: {
  name: string;
  description?: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
  className?: string;
  busy?: boolean;
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="scrim" />
        <Dialog.Content
          className={"modal " + className + (wide ? " wide" : "")}
          aria-describedby={undefined}
        >
          <div className="modal-header">
            <Dialog.Title>{name}</Dialog.Title>
            <Dialog.Close asChild>
              <button className="icon-button" aria-label="Close" disabled={busy}>
                <X size={17} />
              </button>
            </Dialog.Close>
          </div>
          {description && <Dialog.Description className="description">{description}</Dialog.Description>}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
type Option = { value: string; label: string };
export function Choice({
  label,
  value,
  options,
  onChange,
  ariaLabel,
  disabled,
}: {
  label?: string;
  value: string;
  options: readonly (string | Option)[];
  onChange: (v: string) => void;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  const opts = options.map((o) => (typeof o === "string" ? { label: titleCase(o), value: o } : o));
  const current = opts.find((item) => item.value === value);
  return (
    <div className="control">
      {label && <span className="field-name">{label}</span>}
      <Select.Root value={value || undefined} onValueChange={onChange} disabled={disabled}>
        <Select.Trigger type="button" className="field choice" aria-label={ariaLabel ?? label}>
          <span>{current?.label ?? (value || "Choose")}</span>
          <ChevronDown size={15} />
        </Select.Trigger>
        <Select.Portal>
          <Select.Content
            className="popup choice-popup"
            position="popper"
            align="start"
            sideOffset={5}
            collisionPadding={10}
          >
            <Select.ScrollUpButton className="scroll-arrow">
              <ChevronUp size={15} />
            </Select.ScrollUpButton>
            <Select.Viewport>
              {opts.map((opt) => (
                <Select.Item key={opt.value} value={opt.value} className="menu-item">
                  <Select.ItemText>{opt.label}</Select.ItemText>
                  <Select.ItemIndicator className="indicator">
                    <Check size={15} />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.Viewport>
            <Select.ScrollDownButton className="scroll-arrow">
              <ChevronDown size={15} />
            </Select.ScrollDownButton>
          </Select.Content>
        </Select.Portal>
      </Select.Root>
    </div>
  );
}
export function Switch({
  label,
  ariaLabel,
  on,
  change,
  description,
  disabled = false,
}: {
  label: string;
  ariaLabel?: string;
  on: boolean;
  change: (v: boolean) => void;
  description?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="toggle-row"
      role="switch"
      aria-label={ariaLabel ?? label}
      aria-checked={on}
      disabled={disabled}
      onClick={() => change(!on)}
    >
      <span>
        {label}
        {description && <small>{description}</small>}
      </span>
      <i className="switch">
        <i />
      </i>
    </button>
  );
}
function Formatter({
  input,
  value,
  change,
  label,
}: {
  input: RefObject<HTMLInputElement | HTMLTextAreaElement | null>;
  value: string;
  change: (next: string) => void;
  label: string;
}) {
  const [open, set] = useState(false);
  const [hex, setHex] = useState("#88efb6");
  function wrap(tag: string) {
    const control = input.current;
    if (!control) return;
    let start = control.selectionStart ?? 0,
      end = control.selectionEnd ?? 0;
    if (start === end) {
      start = 0;
      end = value.length;
    }
    const open = "<" + tag + ">",
      close = "</" + tag.split(":")[0] + ">";
    change(value.slice(0, start) + open + value.slice(start, end) + close + value.slice(end));
    set(false);
    requestAnimationFrame(() => {
      control.focus();
      control.setSelectionRange(start + open.length, end + open.length);
    });
  }
  return (
    <Popover.Root open={open} onOpenChange={set}>
      <Popover.Trigger
        type="button"
        aria-label={"Format " + label}
        title="Format text"
        className="format-icon"
      >
        <Palette size={15} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          collisionPadding={12}
          onCloseAutoFocus={(event) => event.preventDefault()}
          className="popup format-panel"
        >
          <h4>Text formatting</h4>
          <div className="format-buttons">
            {Object.entries({
              bold: Bold,
              italic: Italic,
              underlined: Underline,
              strikethrough: Strikethrough,
            }).map(([tag, Icon]) => (
              <IconButton key={tag} label={titleCase(tag)} onClick={() => wrap(tag)}>
                <Icon size={17} />
              </IconButton>
            ))}
            <IconButton label="Gradient" onClick={() => wrap("gradient:#65fadb:#a6c5ff")}>
              <Paintbrush size={17} />
            </IconButton>
          </div>
          <div className="palette">
            {Object.entries(colors).map(([name, color]) => (
              <button
                type="button"
                key={name}
                aria-label={titleCase(name)}
                style={{ background: color }}
                title={titleCase(name)}
                onClick={() => wrap(name)}
              />
            ))}
          </div>
          <div className="pick-color">
            <input
              aria-label="Custom color"
              type="color"
              value={hex}
              onChange={(e) => setHex(e.target.value)}
            />
            <input
              aria-label="Hex color"
              maxLength={7}
              value={hex}
              onChange={(e) => setHex(e.target.value)}
            />
            <button type="button" disabled={!/^#[0-9a-f]{6}$/i.test(hex)} onClick={() => wrap(hex)}>
              Apply
            </button>
          </div>
          <small>Applies to your selection or the whole field.</small>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
type TextProps = {
  label: string;
  value?: string | null;
  change: (v: string) => void;
  hint?: ReactNode;
  format?: boolean;
  placeholder?: string;
  mono?: boolean;
  multiline?: boolean;
  error?: string;
  ariaLabel?: string;
  autoFocus?: boolean;
  maxLength?: number;
  hideLabel?: boolean;
  suggestions?: string[];
  prefix?: ReactNode;
  suffix?: ReactNode;
};
export function TextField({
  label,
  value,
  change,
  hint,
  format,
  placeholder,
  mono,
  multiline,
  error,
  ariaLabel,
  autoFocus,
  maxLength,
  hideLabel,
  suggestions,
  prefix,
  suffix,
}: TextProps) {
  const id = useId();
  const ref = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const props = {
    id,
    placeholder,
    autoFocus,
    maxLength,
    "aria-label": ariaLabel ?? label,
    "aria-invalid": !!error,
    value: value ?? "",
    spellCheck: false,
    autoComplete: "off",
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(e.target.value),
    ref: (node: HTMLInputElement | HTMLTextAreaElement | null) => {
      ref.current = node;
    },
  };
  return (
    <div className="control">
      {!hideLabel && (
        <label className="field-name" htmlFor={id}>
          {label}
        </label>
      )}
      <div
        className={
          "field" + (mono ? " mono" : "") + (error ? " invalid" : "") + (multiline ? " multiline" : "")
        }
      >
        {prefix}
        {multiline ? (
          <textarea {...props} rows={3} />
        ) : (
          <input {...props} list={suggestions?.length ? id + "-options" : undefined} />
        )}
        {!!suggestions?.length && (
          <datalist id={id + "-options"}>
            {suggestions.map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
        )}
        {format && (
          <Formatter input={ref} value={value ?? ""} change={change} label={ariaLabel ?? label} />
        )}
        {suffix}
      </div>
      {(hint || error) && <small className={error ? "field-error" : "hint"}>{error || hint}</small>}
    </div>
  );
}

type NumProps = {
  label: string;
  min?: number;
  max?: number;
  value?: number | null;
  change: (v: number | undefined) => void;
  placeholder?: number | string;
  unit?: string;
  decimal?: boolean;
  suffix?: ReactNode;
};
export function NumberField({
  label,
  min = 0,
  max = 2147483647,
  value,
  change,
  placeholder,
  unit,
  decimal,
  suffix,
}: NumProps) {
  const id = useId();
  const [draft, setDraft] = useState<string>();
  function update(v: string) {
    setDraft(v);
    if (v === "") change(undefined);
    else if (Number.isFinite(Number(v)))
      change(Math.min(2147483647, Math.max(-2147483648, decimal ? Number(v) : Math.trunc(Number(v)))));
  }
  return (
    <div className="control">
      <label className="field-name" htmlFor={id}>
        {label}
      </label>
      <span className="field">
        <input
          id={id}
          aria-label={label}
          type="number"
          min={min}
          max={max}
          step={decimal ? "any" : 1}
          value={draft ?? value ?? ""}
          onBlur={() => setDraft(undefined)}
          placeholder={String(placeholder ?? "")}
          onChange={(e) => update(e.target.value)}
        />
        {unit && <span className="unit">{unit}</span>}
        {suffix}
      </span>
    </div>
  );
}

const suggested = [
  "paper",
  "name_tag",
  "diamond_sword",
  "barrier",
  "book",
  "writable_book",
  "emerald",
  "redstone",
  "diamond",
  "iron_ingot",
  "oak_sign",
  "feather",
  "arrow",
  "lime_concrete",
  "red_concrete",
  "ender_pearl",
  "golden_apple",
  "amethyst_shard",
];
const ordered = [...new Set([...suggested, ...materials])];
// Mounted only while its popup is open, so closed fields don't search the catalog.
function ItemSearch({
  value,
  choose,
  items,
  note,
}: {
  value: string;
  choose: (key: string) => void;
  items: string[];
  note: string;
}) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(72);
  const term = materialKey(query.trim());
  const results = items.filter((key) => key.includes(term));
  return (
    <>
      <label className="field">
        <Search size={15} />
        <input
          placeholder="Find a material…"
          aria-label="Find a material"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(72);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results[0]) {
              e.preventDefault();
              choose(results[0]);
            }
          }}
        />
      </label>
      <div
        className="material-grid"
        key={query}
        onScroll={(e) => {
          const el = e.currentTarget;
          if (el.scrollTop + el.clientHeight > el.scrollHeight - 38) setLimit((v) => v + 72);
        }}
      >
        {results.slice(0, limit).map((key) => {
          const name = titleCase(key);
          const release = releaseOf(key);
          return (
            <Tip key={key} text={release ? name + " · Java " + release + " or newer" : name}>
              <button
                type="button"
                aria-label={release ? name + ", " + release + "+" : name}
                aria-pressed={key === materialKey(value)}
                onClick={() => choose(key)}
              >
                <Item name={key} size={24} />
                {release && <small className="release">{release}+</small>}
              </button>
            </Tip>
          );
        })}
      </div>
      {!results.length ? (
        <p>No matching materials</p>
      ) : (
        <small>
          {results.length.toLocaleString("en-US")} materials · {note}
        </small>
      )}
    </>
  );
}
// Every field that takes an item opens this search. The trigger is the field's own.
export function ItemPicker({
  value,
  pick,
  items = ordered,
  align = "end",
  note = "Java Edition",
  children,
}: {
  value: string;
  pick: (key: string) => void;
  items?: string[];
  align?: "start" | "end";
  note?: string;
  children: ReactElement;
}) {
  const [open, setOpen] = useState(false);
  function choose(key: string) {
    pick(key);
    setOpen(false);
  }
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      {children}
      <Popover.Portal>
        <Popover.Content align={align} sideOffset={6} collisionPadding={12} className="popup materials">
          <ItemSearch {...{ value, choose, items, note }} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
export function Material({
  value,
  change,
  label = "Material",
  ariaLabel,
  items,
  icon = value,
}: {
  value: string;
  change: (name: string) => void;
  label?: string;
  ariaLabel?: string;
  items?: string[];
  icon?: string;
}) {
  const release = releaseOf(value);
  return (
    <div className="control">
      <span className="field-name">{label}</span>
      <ItemPicker value={value} pick={(key) => change(key.toUpperCase())} items={items}>
        <Popover.Trigger type="button" className="field choice" aria-label={ariaLabel ?? label}>
          <span>
            <Item name={icon} />
            {titleCase(materialKey(value))}
            {release && <small className="release">{release}+</small>}
          </span>
          <ChevronDown size={15} />
        </Popover.Trigger>
      </ItemPicker>
    </div>
  );
}

export function Fold({
  title,
  description,
  icon,
  children,
  open = false,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  children: ReactNode;
  open?: boolean;
}) {
  const [expanded, setExpanded] = useState(open);
  return (
    <div className={"fold" + (expanded ? " expanded" : "")}>
      <button
        type="button"
        className="fold-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        {icon && <span className="fold-art">{icon}</span>}
        <span>
          {title}
          {description && <small>{description}</small>}
        </span>
        <ChevronDown size={16} />
      </button>
      {expanded && <div className="fold-content">{children}</div>}
    </div>
  );
}
