import { useCallback, useEffect, useMemo, useState } from "react";
import type { Preset, Scene, Status } from "shared";
import { api } from "./api";
import { StripPreview } from "./StripPreview";

function App() {
  const [presets, setPresets] = useState<Preset[]>([]);
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showAdd, setShowAdd] = useState(false);

  const presetName = useMemo(() => {
    const map = new Map(presets.map((p) => [p.id, p.name]));
    return (id: string) => map.get(id) ?? id;
  }, [presets]);

  const refreshScenes = useCallback(async () => {
    setScenes(await api.scenes());
  }, []);

  // Initial load.
  useEffect(() => {
    (async () => {
      try {
        const [p, s] = await Promise.all([api.presets(), api.scenes()]);
        setPresets(p);
        setScenes(s);
      } catch (e) {
        setError(String(e instanceof Error ? e.message : e));
      }
    })();
  }, []);

  // Poll status every 2s.
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const s = await api.status();
        if (alive) setStatus(s);
      } catch {
        if (alive) setStatus(null);
      }
    };
    tick();
    const id = setInterval(tick, 2000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  };

  const addScene = (name: string, presetId: string) =>
    run(async () => {
      await api.createScene({ name, presetId });
      await refreshScenes();
      setShowAdd(false);
    });

  const setActive = (id: string) =>
    run(async () => {
      await api.setActive(id);
      setStatus(await api.status());
    });

  const remove = (id: string) =>
    run(async () => {
      await api.deleteScene(id);
      await refreshScenes();
      setStatus(await api.status());
    });

  const activeId = status?.activeSceneId ?? null;
  const activePresetId = scenes.find((s) => s.id === activeId)?.presetId ?? "off";

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100">
      <div className="mx-auto max-w-2xl px-5 py-8 flex flex-col gap-6">
        <header className="flex items-center justify-between gap-3">
          <h1 className="text-3xl font-black tracking-tight">desktop-hue</h1>
          <div className="flex items-center gap-3">
            <StatusBadge
              status={status}
              activeName={activeId ? presetNameOfScene(scenes, activeId, presetName) : null}
            />
            <button
              onClick={() => setShowAdd(true)}
              aria-label="Add scene"
              title="Add scene"
              className="rounded-md border border-neutral-700 p-2 text-neutral-300 hover:bg-neutral-800 hover:text-white"
            >
              <GearIcon className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Live illustration of the current state (the active scene). */}
        <StripPreview presetId={activePresetId} className="h-10" />

        {error && (
          <div className="rounded-md bg-red-950 border border-red-800 px-3 py-2 text-sm text-red-200">
            {error}
          </div>
        )}

        {/* Scenes */}
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-400">
            Scenes
          </h2>
          {scenes.length === 0 && (
            <p className="text-neutral-500 text-sm">No scenes yet — tap the gear to add one.</p>
          )}
          <ul className="flex flex-col gap-2">
            {scenes.map((s) => {
              const isActive = s.id === activeId;
              return (
                <li
                  key={s.id}
                  className={`flex items-center gap-3 rounded-lg border px-4 py-3 ${
                    isActive
                      ? "border-emerald-500 bg-emerald-500/10"
                      : "border-neutral-800 bg-neutral-900"
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="font-medium truncate">{s.name}</div>
                    <div className="text-xs text-neutral-400">{presetName(s.presetId)}</div>
                  </div>
                  <button
                    disabled={busy || isActive}
                    onClick={() => setActive(s.id)}
                    className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium disabled:opacity-40 enabled:hover:bg-emerald-500"
                  >
                    {isActive ? "Active" : "Set active"}
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => remove(s.id)}
                    className="rounded-md border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 disabled:opacity-40 enabled:hover:bg-neutral-800"
                  >
                    Delete
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {showAdd && (
        <AddSceneModal
          presets={presets}
          busy={busy}
          onClose={() => setShowAdd(false)}
          onAdd={addScene}
        />
      )}
    </div>
  );
}

function AddSceneModal({
  presets,
  busy,
  onClose,
  onAdd,
}: {
  presets: Preset[];
  busy: boolean;
  onClose: () => void;
  onAdd: (name: string, presetId: string) => void;
}) {
  const [name, setName] = useState("");
  const [presetId, setPresetId] = useState(presets[0]?.id ?? "");

  // Close on Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || !presetId) return;
    onAdd(trimmed, presetId);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-xl border border-neutral-800 bg-neutral-900 p-5 flex flex-col gap-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Add scene</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1 text-neutral-400 hover:bg-neutral-800 hover:text-white"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={submit} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-neutral-400">Name</span>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Evening"
              className="rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 outline-none focus:border-neutral-500"
            />
          </label>

          <label className="flex flex-col gap-1 text-sm">
            <span className="text-neutral-400">Effect</span>
            <select
              value={presetId}
              onChange={(e) => setPresetId(e.target.value)}
              className="rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 outline-none focus:border-neutral-500"
            >
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          {presetId && (
            <div className="flex flex-col gap-1.5">
              <StripPreview presetId={presetId} className="h-7" />
              <p className="text-xs text-neutral-500">
                {presets.find((p) => p.id === presetId)?.description}
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-neutral-700 px-3 py-2 text-sm text-neutral-300 hover:bg-neutral-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !name.trim() || !presetId}
              className="rounded-md bg-white px-4 py-2 text-sm font-medium text-black disabled:opacity-40 enabled:hover:bg-neutral-200"
            >
              Add scene
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function presetNameOfScene(
  scenes: Scene[],
  sceneId: string,
  presetName: (id: string) => string,
): string | null {
  const s = scenes.find((x) => x.id === sceneId);
  return s ? `${s.name} · ${presetName(s.presetId)}` : null;
}

function StatusBadge({
  status,
  activeName,
}: {
  status: Status | null;
  activeName: string | null;
}) {
  const connected = status?.espConnected ?? false;
  return (
    <div className="flex flex-col items-end gap-1 text-right">
      <div className="flex items-center gap-2 text-sm">
        <span
          className={`inline-block h-2.5 w-2.5 rounded-full ${
            connected ? "bg-emerald-500" : "bg-red-500"
          }`}
        />
        <span className="text-neutral-300">
          {connected ? "ESP connected" : "ESP offline"}
        </span>
      </div>
      <div className="text-xs text-neutral-500 max-w-[14rem] truncate">
        {activeName ? `▶ ${activeName}` : "nothing playing"}
      </div>
    </div>
  );
}

function GearIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function CloseIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

export default App;
