import { useRef, useState } from "react";
import {
  Check,
  Download,
  Image as ImageIcon,
  LayoutGrid,
  Palette,
  RotateCcw,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { BACKGROUND_PRESETS } from "../theme/backgrounds";
import { useTheme } from "../theme/ThemeProvider";
import { ACCENT_PRESETS, ALL_WIDGETS } from "../theme/themeTypes";

interface ThemeStudioDrawerProps {
  open: boolean;
  onClose: () => void;
  onResetLayout: () => void;
}

export function ThemeStudioDrawer({
  open,
  onClose,
  onResetLayout,
}: ThemeStudioDrawerProps) {
  const {
    theme,
    customWallpaperUrl,
    customWallpaperName,
    updateTheme,
    toggleWidget,
    selectCustomWallpaper,
    clearCustomWallpaper,
    resetTheme,
    exportThemeJson,
    importThemeJson,
  } = useTheme();

  const [hexDraft, setHexDraft] = useState(theme.accentColor);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) {
    return null;
  }

  const handleSelectAccent = (hex: string) => {
    setHexDraft(hex);
    updateTheme({ accentColor: hex });
  };

  const handleHexInputChange = (value: string) => {
    setHexDraft(value);
    if (/^#[0-9a-fA-F]{6}$/.test(value)) {
      updateTheme({ accentColor: value });
    }
  };

  const handleImportWallpaper = async () => {
    setStatusMessage(null);
    const ok = await selectCustomWallpaper();
    if (ok) {
      setStatusMessage("Fond d'écran local appliqué.");
    }
  };

  const handleExportJson = () => {
    const json = exportThemeJson();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mt5dash-theme.json";
    a.click();
    URL.revokeObjectURL(url);
    setStatusMessage("Thème exporté (mt5dash-theme.json).");
  };

  const handleImportJsonFile = async (file: File) => {
    const text = await file.text();
    const res = importThemeJson(text);
    if (res.ok) {
      setStatusMessage("Thème importé avec succès.");
    } else {
      setStatusMessage(res.error ?? "Échec de l'importation du thème.");
    }
  };

  const handleResetAll = () => {
    resetTheme();
    onResetLayout();
    setHexDraft("#38bdf8");
    setStatusMessage("Thème et disposition réinitialisés.");
  };

  const groups: Array<"KPIs" | "Graphiques" | "Tableaux"> = [
    "KPIs",
    "Graphiques",
    "Tableaux",
  ];

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/45 backdrop-blur-[2px]">
      <div className="flex-1" onClick={onClose} />
      <aside className="glass-drawer flex h-full w-full max-w-md flex-col">
        {/* En-tête */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent/15 text-accent">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight text-terminal-text">
                Studio d&apos;interface
              </h2>
              <p className="text-[11px] text-terminal-muted">
                Glassmorphism, fond local &amp; widgets
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le Studio d'interface"
            className="rounded-lg p-1.5 text-terminal-muted transition hover:bg-white/10 hover:text-terminal-text"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Contenu défilant */}
        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {statusMessage && (
            <div className="rounded-xl border border-accent/40 bg-accent/10 px-3 py-2 text-xs text-accent">
              {statusMessage}
            </div>
          )}

          {/* 1. Arrière-plan */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-terminal-muted">
              <ImageIcon className="h-3.5 w-3.5 text-accent" />
              Arrière-plan (100 % local)
            </div>

            <div className="grid grid-cols-2 gap-2">
              {BACKGROUND_PRESETS.map((preset) => {
                const active = theme.backgroundPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => updateTheme({ backgroundPreset: preset.id })}
                    className={`group relative overflow-hidden rounded-xl border p-2.5 text-left transition ${
                      active
                        ? "border-accent ring-1 ring-accent/60"
                        : "border-white/10 hover:border-white/25"
                    }`}
                  >
                    <div
                      className="mb-2 h-11 w-full rounded-lg border border-white/10"
                      style={preset.style}
                    />
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-terminal-text">
                        {preset.name}
                      </span>
                      {active && <Check className="h-3.5 w-3.5 text-accent" />}
                    </div>
                    <p className="truncate text-[10px] text-terminal-muted">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Fond d'écran personnalisé */}
            <div className="glass-pill rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void handleImportWallpaper()}
                  className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent/15 px-3 text-xs font-semibold text-accent transition hover:bg-accent/25"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Importer une image locale
                </button>
                {customWallpaperUrl && (
                  <button
                    type="button"
                    onClick={() => void clearCustomWallpaper()}
                    className="inline-flex h-8 items-center justify-center rounded-lg border border-white/10 px-2.5 text-xs text-terminal-muted hover:border-loss/60 hover:text-loss"
                    title="Supprimer le fond personnalisé"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {customWallpaperUrl && (
                <button
                  type="button"
                  onClick={() => updateTheme({ backgroundPreset: "custom" })}
                  className={`flex w-full items-center gap-2.5 rounded-lg border p-1.5 text-left transition ${
                    theme.backgroundPreset === "custom"
                      ? "border-accent bg-accent/10"
                      : "border-white/10 hover:border-white/25"
                  }`}
                >
                  <img
                    src={customWallpaperUrl}
                    alt="Aperçu fond personnalisé"
                    className="h-9 w-14 rounded object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-terminal-text">
                      {customWallpaperName ?? "Image locale"}
                    </div>
                    <div className="text-[10px] text-terminal-muted">
                      Stockée dans userData (hors localStorage)
                    </div>
                  </div>
                  {theme.backgroundPreset === "custom" && (
                    <Check className="h-4 w-4 shrink-0 text-accent" />
                  )}
                </button>
              )}

              <div className="space-y-2 pt-1">
                <label className="block text-xs">
                  <div className="mb-1 flex justify-between text-[11px] text-terminal-muted">
                    <span>Assombrissement du fond</span>
                    <span className="font-mono text-terminal-text">{theme.bgDim} %</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={85}
                    value={theme.bgDim}
                    onChange={(e) => updateTheme({ bgDim: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </label>

                <label className="block text-xs">
                  <div className="mb-1 flex justify-between text-[11px] text-terminal-muted">
                    <span>Flou d&apos;arrière-plan</span>
                    <span className="font-mono text-terminal-text">{theme.bgBlur} px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    value={theme.bgBlur}
                    onChange={(e) => updateTheme({ bgBlur: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </label>
              </div>
            </div>
          </section>

          {/* 2. Couleur d'accentuation */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-terminal-muted">
              <Palette className="h-3.5 w-3.5 text-accent" />
              Couleur d&apos;accentuation
            </div>

            <div className="flex flex-wrap gap-2">
              {ACCENT_PRESETS.map((preset) => {
                const active =
                  theme.accentColor.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() => handleSelectAccent(preset.hex)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${
                      active
                        ? "border-accent bg-accent/15 text-terminal-text"
                        : "border-white/10 bg-white/5 text-terminal-muted hover:border-white/25 hover:text-terminal-text"
                    }`}
                  >
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: preset.hex }}
                    />
                    {preset.name}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Sélecteur de couleur libre"
                value={theme.accentColor}
                onChange={(e) => handleSelectAccent(e.target.value)}
                className="h-8 w-11 cursor-pointer rounded-lg border border-white/15 bg-transparent p-0.5"
              />
              <input
                type="text"
                value={hexDraft}
                onChange={(e) => handleHexInputChange(e.target.value)}
                placeholder="#38bdf8"
                maxLength={7}
                className="glass-input h-8 flex-1 rounded-lg px-2.5 font-mono text-xs uppercase"
              />
            </div>
          </section>

          {/* 3. Réglages Glassmorphism */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-terminal-muted">
              <Sliders className="h-3.5 w-3.5 text-accent" />
              Réglages Glassmorphism
            </div>

            <div className="glass-pill space-y-3 rounded-xl p-3.5">
              <label className="block">
                <div className="mb-1 flex justify-between text-[11px] text-terminal-muted">
                  <span>Opacité des cartes</span>
                  <span className="font-mono text-terminal-text">
                    {theme.cardOpacity} %
                  </span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={90}
                  value={theme.cardOpacity}
                  onChange={(e) =>
                    updateTheme({ cardOpacity: Number(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </label>

              <label className="block">
                <div className="mb-1 flex justify-between text-[11px] text-terminal-muted">
                  <span>Intensité du flou vitré</span>
                  <span className="font-mono text-terminal-text">
                    {theme.glassBlur} px
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={24}
                  value={theme.glassBlur}
                  onChange={(e) => updateTheme({ glassBlur: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </label>

              <label className="block">
                <div className="mb-1 flex justify-between text-[11px] text-terminal-muted">
                  <span>Reflets &amp; bordures lumineuses</span>
                  <span className="font-mono text-terminal-text">
                    {theme.highlightIntensity} %
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={theme.highlightIntensity}
                  onChange={(e) =>
                    updateTheme({ highlightIntensity: Number(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </label>

              <label className="block">
                <div className="mb-1 flex justify-between text-[11px] text-terminal-muted">
                  <span>Arrondi des cartes</span>
                  <span className="font-mono text-terminal-text">
                    {theme.cardRadius} px
                  </span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={24}
                  value={theme.cardRadius}
                  onChange={(e) =>
                    updateTheme({ cardRadius: Number(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </label>
            </div>
          </section>

          {/* 4. Visibilité des widgets */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-terminal-muted">
              <LayoutGrid className="h-3.5 w-3.5 text-accent" />
              Widgets affichés
            </div>

            <div className="space-y-3">
              {groups.map((group) => (
                <div key={group} className="glass-pill rounded-xl p-3">
                  <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-terminal-muted">
                    {group}
                  </div>
                  <div className="space-y-1.5">
                    {ALL_WIDGETS.filter((w) => w.group === group).map((widget) => {
                      const enabled = theme.visibleWidgets[widget.id];
                      return (
                        <button
                          key={widget.id}
                          type="button"
                          onClick={() => toggleWidget(widget.id)}
                          className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-xs transition hover:bg-white/5"
                        >
                          <span
                            className={
                              enabled ? "text-terminal-text" : "text-terminal-muted"
                            }
                          >
                            {widget.label}
                          </span>
                          <span
                            className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
                              enabled ? "bg-accent" : "bg-white/15"
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-slate-950 transition ${
                                enabled ? "translate-x-4" : "translate-x-1"
                              }`}
                            />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 5. Export / Import JSON & Reset */}
          <section className="space-y-2 border-t border-white/10 pt-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="glass-pill inline-flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-medium text-terminal-text transition hover:border-accent/60"
              >
                <Download className="h-3.5 w-3.5 text-accent" />
                Exporter JSON
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="glass-pill inline-flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-medium text-terminal-text transition hover:border-accent/60"
              >
                <Upload className="h-3.5 w-3.5 text-accent" />
                Importer JSON
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void handleImportJsonFile(file);
                    e.target.value = "";
                  }
                }}
              />
            </div>

            <button
              type="button"
              onClick={handleResetAll}
              className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 text-xs text-terminal-muted transition hover:border-loss/60 hover:text-loss"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Réinitialiser le thème et la disposition
            </button>
          </section>
        </div>
      </aside>
    </div>
  );
}
