import { useMemo, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Boxes, Check, ChevronDown, PackageOpen, Search, Trash2 } from "lucide-react";
import { usePack } from "../pack/PackContext";
import { itemKey, resolveIcon, type PreviewItem } from "../pack/models";
import { materials, ModelIcon, releaseOf } from "../preview/Item";
import { IconButton, ItemPicker, TextField } from "./Controls";

function count(value: number, noun: string) {
  return value.toLocaleString("en-US") + " " + noun + (value === 1 ? "" : "s");
}

export function PackControls() {
  const { pack, loading, error, load } = usePack();
  const file = useRef<HTMLInputElement>(null);
  return (
    <div
      className="pack-controls"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const dropped = e.dataTransfer.files[0];
        if (dropped && !loading) load(dropped);
      }}
    >
      <h4>Resource pack</h4>
      <input
        ref={file}
        type="file"
        hidden
        aria-label="Resource pack ZIP"
        accept=".zip,application/zip"
        onChange={(e) => {
          const next = e.target.files?.[0];
          if (next) load(next);
          e.target.value = "";
        }}
      />
      {pack && (
        <div className="pack-name" aria-live="polite">
          <PackageOpen size={17} />
          <div>
            <strong title={pack.name}>{pack.name}</strong>
            <small>
              {[
                pack.items.size && count(pack.items.size, "item model"),
                pack.variants.size &&
                  count(
                    [...pack.variants.values()].reduce((n, v) => n + v.length, 0),
                    "variant",
                  ),
                pack.textures.size && count(pack.textures.size, "texture"),
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </div>
          <IconButton label="Remove resource pack" disabled={loading} onClick={() => load()}>
            <Trash2 size={15} />
          </IconButton>
        </div>
      )}
      <button
        type="button"
        className="secondary full"
        disabled={loading}
        onClick={() => file.current?.click()}
      >
        <PackageOpen size={15} />
        {loading ? "Reading ZIP…" : pack ? "Replace resource pack" : "Import resource pack"}
      </button>
      {error && (
        <small role="alert" className="field-error">
          {error}
        </small>
      )}
      {!!pack?.skipped && <small>Skipped {count(pack.skipped, "unreadable pack file")}.</small>}
      <small>
        {pack ? "Browse icons beside Item model or Model data. " : "Java Edition ZIP up to 128 MiB. "}
        The pack stays in this tab and clears on reload.
      </small>
      {!pack && (
        <small>
          <a href="/studio-demo.zip" download>
            Download the sample ZIP
          </a>{" "}
          to try model data 42–44 on paper.
        </small>
      )}
    </div>
  );
}

export function PackButton() {
  const { pack } = usePack();
  return (
    <Popover.Root>
      <Popover.Trigger
        type="button"
        className="icon-button pack-button"
        aria-label="Resource pack"
        title={pack ? "Resource pack · " + pack.name : "Resource pack"}
      >
        <PackageOpen size={16} className={pack ? "pack-active" : undefined} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} collisionPadding={10} className="popup pack-popup">
          <PackControls />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

type Variant = PreviewItem & { custom_model_data: number };
type PickerProps = { item: PreviewItem } & (
  | { kind: "model"; change: (key: string) => void }
  | { kind: "data"; change: (variant: Variant) => void; allItems?: boolean }
);

const materialKeys = new Set(materials.map((name) => "minecraft:" + name));
function variant(item: PreviewItem, key: string, data: number): Variant {
  if (key === itemKey(item)) return { ...item, custom_model_data: data };
  if (materialKeys.has(key))
    return { name: key.slice("minecraft:".length).toUpperCase(), custom_model_data: data };
  return { name: item.name, item_model: key, custom_model_data: data };
}

export function PackPicker(props: PickerProps) {
  const { item, kind } = props;
  const { pack } = usePack();
  const [open, show] = useState(false);
  const [query, search] = useState("");
  const [limit, setLimit] = useState(40);
  const key = itemKey(item);
  const label = kind === "model" ? "Browse item models" : "Browse model data";
  const all = props.kind === "data" && props.allItems;
  const options = useMemo(() => {
    if (!open || !pack) return [];
    if (kind === "model") return [...pack.items.keys()].sort().map((id) => ({ id, value: id }));
    const others = all ? [...pack.variants.keys()].filter((id) => id !== key).sort() : [];
    return [key, ...others].flatMap((id) =>
      (pack.variants.get(id) ?? []).map((data) => ({ id, value: String(data) })),
    );
  }, [open, pack, key, kind, all]);
  const term = query.trim().toLowerCase();
  const matches = term ? options.filter(({ id, value }) => (id + " " + value).includes(term)) : options;
  function pick({ id, value }: { id: string; value: string }) {
    if (props.kind === "model") props.change(id);
    else props.change(variant(item, id, Number(value)));
    show(false);
  }
  return (
    <Popover.Root
      open={open}
      onOpenChange={(value) => {
        show(value);
        search("");
        setLimit(40);
      }}
    >
      <Popover.Trigger type="button" className="format-icon" aria-label={label} title={label}>
        <Boxes size={16} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} collisionPadding={10} className="popup pack-popup">
          {!pack ? (
            <PackControls />
          ) : (
            <>
              <h4 title={pack.name}>
                {kind === "model" ? "Item models" : all ? "Model data" : "Model data · " + key}
              </h4>
              {options.length > 0 && (
                <label className="field">
                  <Search size={15} />
                  <input
                    aria-label={kind === "model" ? "Find an item model" : "Find model data"}
                    placeholder={kind === "model" ? "Find an item model…" : "Find model data…"}
                    autoComplete="off"
                    spellCheck={false}
                    value={query}
                    onChange={(e) => {
                      search(e.target.value);
                      setLimit(40);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && matches.length) {
                        e.preventDefault();
                        pick(matches[0]);
                      }
                    }}
                  />
                </label>
              )}
              {!!matches.length && (
                <div className="pack-choices" key={query}>
                  {matches.slice(0, limit).map(({ id, value }) => {
                    const preview =
                      kind === "model" ? { ...item, item_model: id } : variant(item, id, Number(value));
                    const current =
                      kind === "model"
                        ? !!item.item_model && key === id
                        : key === id && item.custom_model_data === Number(value);
                    return (
                      <button
                        key={id + " " + value}
                        type="button"
                        className="menu-item"
                        aria-pressed={current}
                        onClick={() => pick({ id, value })}
                      >
                        <ModelIcon item={preview} size={24} />
                        <span>{value}</span>
                        {kind === "data" && id !== key && <small>Use {id}</small>}
                        {current && <Check className="indicator" size={14} />}
                      </button>
                    );
                  })}
                  {limit < matches.length && (
                    <button
                      type="button"
                      className="secondary full"
                      onClick={() => setLimit(limit + 40)}
                    >
                      Show more
                    </button>
                  )}
                </div>
              )}
              {!matches.length && (
                <small>
                  {options.length
                    ? "No matches."
                    : kind === "model"
                      ? "This pack has no item model keys. Check Model data for the selected material."
                      : all
                        ? "This pack has no numeric variants. Check Item model for named icons."
                        : "No numeric variants for this item. Choose a different material or item model."}
                </small>
              )}
              {all && matches.some(({ id }) => id !== key) && (
                <small>Choosing a different item also changes the material or item model.</small>
              )}
              <small className="pack-source" title={pack.name}>
                {pack.name}
              </small>
            </>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function ModelField({
  item,
  change,
  label = "Item model",
  ariaLabel,
}: {
  item: PreviewItem;
  change: (value: string) => void;
  label?: string;
  ariaLabel?: string;
}) {
  const { pack } = usePack();
  const preview = resolveIcon(pack, item);
  const release = item.item_model && releaseOf(item.item_model);
  return (
    <TextField
      label={label}
      ariaLabel={ariaLabel}
      mono
      value={item.item_model}
      placeholder="pack:ui/icon"
      change={change}
      prefix={
        // Every item is also a model that any other item can use.
        <ItemPicker
          value={item.item_model ?? ""}
          pick={(key) => change("minecraft:" + key)}
          align="start"
          note="Changes the look only"
        >
          <Popover.Trigger
            type="button"
            className="item-trigger"
            aria-label={"Choose an item for " + (ariaLabel ?? label)}
            title="Choose an item"
          >
            <ModelIcon item={item} size={20} />
            <ChevronDown size={13} />
          </Popover.Trigger>
        </ItemPicker>
      }
      suffix={
        <>
          {release && <small className="release">{release}+</small>}
          <PackPicker item={item} kind="model" change={change} />
        </>
      }
      hint={preview.kind === "fallback" ? preview.reason + " Showing the base item." : undefined}
    />
  );
}
