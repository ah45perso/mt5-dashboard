import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import {
  ClipboardPaste,
  ImagePlus,
  Loader2,
  Maximize2,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import type { MT5DashApiClient } from "../api";
import { formatCurrency, formatDateTime, formatPrice } from "../format";
import type { ScreenshotRecord, TradeDetail } from "../types";

interface TradeInspectorDrawerProps {
  api: MT5DashApiClient;
  positionId: number | null;
  currency: string;
  onClose: () => void;
  onTradeUpdated: (updated: TradeDetail) => void;
}

export function TradeInspectorDrawer({
  api,
  positionId,
  currency,
  onClose,
  onTradeUpdated,
}: TradeInspectorDrawerProps) {
  const [trade, setTrade] = useState<TradeDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [notes, setNotes] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const [initialSlInput, setInitialSlInput] = useState("");
  const [takeProfitInput, setTakeProfitInput] = useState("");
  const [riskAmountInput, setRiskAmountInput] = useState("");
  const [savingRisk, setSavingRisk] = useState(false);
  const [riskFeedback, setRiskFeedback] = useState<string | null>(null);

  const [caption, setCaption] = useState("");
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [shotUrls, setShotUrls] = useState<Record<string, string>>({});
  const shotUrlsRef = useRef<Record<string, string>>({});
  const [zoomedShot, setZoomedShot] = useState<{
    record: ScreenshotRecord;
    url: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const revokeAllUrls = useCallback(() => {
    for (const url of Object.values(shotUrlsRef.current)) {
      URL.revokeObjectURL(url);
    }
    shotUrlsRef.current = {};
    setShotUrls({});
  }, []);

  const loadScreenshotUrls = useCallback(
    async (screenshots: ScreenshotRecord[]) => {
      const next: Record<string, string> = {};
      for (const shot of screenshots) {
        try {
          next[shot.id] = await api.fetchScreenshotObjectUrl(shot.id);
        } catch {
          // Ignore individual broken image loads
        }
      }
      revokeAllUrls();
      shotUrlsRef.current = next;
      setShotUrls(next);
    },
    [api, revokeAllUrls]
  );

  useEffect(() => {
    if (positionId === null) {
      setTrade(null);
      setZoomedShot(null);
      revokeAllUrls();
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setSaveFeedback(null);

    api
      .getTradeDetail(positionId)
      .then((detail) => {
        if (cancelled) {
          return;
        }
        setTrade(detail);
        setNotes(detail.notes);
        setTags(detail.tags);
        setInitialSlInput(detail.initial_sl !== null ? String(detail.initial_sl) : "");
        setTakeProfitInput(detail.take_profit !== null ? String(detail.take_profit) : "");
        setRiskAmountInput(
          detail.risk_amount !== null ? detail.risk_amount.toFixed(2) : ""
        );
        setRiskFeedback(null);
        void loadScreenshotUrls(detail.screenshots);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Impossible de charger le détail du trade."
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [api, positionId, loadScreenshotUrls, revokeAllUrls]);

  useEffect(() => {
    return () => {
      revokeAllUrls();
    };
  }, [revokeAllUrls]);

  const handleUploadFiles = useCallback(
    async (files: FileList | File[]) => {
      if (positionId === null || files.length === 0) {
        return;
      }
      setUploading(true);
      setError(null);

      try {
        const addedRecords: ScreenshotRecord[] = [];
        for (const file of Array.from(files)) {
          if (!file.type.startsWith("image/")) {
            continue;
          }
          const created = await api.uploadScreenshot(positionId, file, caption.trim());
          addedRecords.push(created);
          const url = await api.fetchScreenshotObjectUrl(created.id);
          shotUrlsRef.current = { ...shotUrlsRef.current, [created.id]: url };
          setShotUrls({ ...shotUrlsRef.current });
        }

        if (addedRecords.length > 0) {
          setCaption("");
          setTrade((prev) => {
            if (!prev) {
              return prev;
            }
            const nextDetail: TradeDetail = {
              ...prev,
              screenshots: [...prev.screenshots, ...addedRecords],
            };
            onTradeUpdated(nextDetail);
            return nextDetail;
          });
        }
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : "Échec de l'envoi de la capture d'écran."
        );
      } finally {
        setUploading(false);
      }
    },
    [api, caption, onTradeUpdated, positionId]
  );

  // Collage presse-papier Ctrl+V quand l'inspecteur est ouvert
  useEffect(() => {
    if (positionId === null) {
      return;
    }

    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) {
        return;
      }
      const imageFiles: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            const ext = item.type.split("/")[1] ?? "png";
            imageFiles.push(
              new File([blob], `clipboard-${Date.now()}.${ext}`, { type: item.type })
            );
          }
        }
      }
      if (imageFiles.length > 0) {
        event.preventDefault();
        void handleUploadFiles(imageFiles);
      }
    };

    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [positionId, handleUploadFiles]);

  // Fermer le zoom plein écran avec Échap
  useEffect(() => {
    if (!zoomedShot) {
      return;
    }
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setZoomedShot(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [zoomedShot]);

  if (positionId === null) {
    return null;
  }

  const addTag = () => {
    const cleaned = tagInput.trim();
    if (!cleaned) {
      return;
    }
    if (!tags.includes(cleaned)) {
      setTags((prev) => [...prev, cleaned]);
    }
    setTagInput("");
  };

  const handleTagKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addTag();
    }
  };

  const removeTag = (target: string) => {
    setTags((prev) => prev.filter((t) => t !== target));
  };

  const handleSaveNotes = async () => {
    if (positionId === null) {
      return;
    }
    setSavingNotes(true);
    setError(null);
    setSaveFeedback(null);
    try {
      const updated = await api.updateTradeNotes(positionId, notes, tags);
      setTrade(updated);
      setNotes(updated.notes);
      setTags(updated.tags);
      onTradeUpdated(updated);
      setSaveFeedback("Notes et tags enregistrés.");
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Erreur lors de l'enregistrement."
      );
    } finally {
      setSavingNotes(false);
    }
  };

  const parseOptionalNumber = (raw: string): number | null => {
    const trimmed = raw.trim().replace(",", ".");
    if (!trimmed) {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  };

  const handleSaveRisk = async () => {
    if (positionId === null) {
      return;
    }
    setSavingRisk(true);
    setError(null);
    setRiskFeedback(null);
    try {
      const updated = await api.updateTradeRisk(positionId, {
        initial_sl: parseOptionalNumber(initialSlInput),
        take_profit: parseOptionalNumber(takeProfitInput),
        risk_amount: parseOptionalNumber(riskAmountInput),
      });
      setTrade(updated);
      setInitialSlInput(updated.initial_sl !== null ? String(updated.initial_sl) : "");
      setTakeProfitInput(
        updated.take_profit !== null ? String(updated.take_profit) : ""
      );
      setRiskAmountInput(
        updated.risk_amount !== null ? updated.risk_amount.toFixed(2) : ""
      );
      onTradeUpdated(updated);
      setRiskFeedback("Gestion du risque mise à jour.");
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Erreur lors de la mise à jour du risque."
      );
    } finally {
      setSavingRisk(false);
    }
  };

  const handleDeleteScreenshot = async (shotId: string) => {
    setError(null);
    try {
      await api.deleteScreenshot(shotId);
      const existingUrl = shotUrlsRef.current[shotId];
      if (existingUrl) {
        URL.revokeObjectURL(existingUrl);
        const clone = { ...shotUrlsRef.current };
        delete clone[shotId];
        shotUrlsRef.current = clone;
        setShotUrls(clone);
      }
      if (zoomedShot?.record.id === shotId) {
        setZoomedShot(null);
      }
      setTrade((prev) => {
        if (!prev) {
          return prev;
        }
        const nextDetail: TradeDetail = {
          ...prev,
          screenshots: prev.screenshots.filter((s) => s.id !== shotId),
        };
        onTradeUpdated(nextDetail);
        return nextDetail;
      });
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Impossible de supprimer la capture."
      );
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files.length > 0) {
      void handleUploadFiles(e.dataTransfer.files);
    }
  };

  return (
    <>
      <div className="fixed inset-y-0 right-0 z-30 flex w-full max-w-xl flex-col border-l border-terminal-border bg-terminal-panel shadow-2xl">
        {/* En-tête */}
        <div className="flex items-center justify-between border-b border-terminal-border px-5 py-3.5">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-terminal-text">
                {trade ? trade.symbol : `Trade #${positionId}`}
              </h2>
              {trade && (
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                    trade.direction === "BUY"
                      ? "bg-profit/15 text-profit"
                      : "bg-loss/15 text-loss"
                  }`}
                >
                  {trade.direction}
                </span>
              )}
            </div>
            <p className="font-mono text-xs text-terminal-muted">
              Position #{positionId}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-terminal-muted transition hover:bg-terminal-elevated hover:text-terminal-text"
            aria-label="Fermer l'inspecteur"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Corps */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {loading && (
            <div className="flex items-center gap-2 text-xs text-terminal-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
              Chargement du trade...
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-loss/50 bg-loss/10 px-3 py-2 text-xs text-loss">
              {error}
            </div>
          )}

          {trade && (
            <>
              {/* Résumé chiffré */}
              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-terminal-border bg-terminal-bg p-3.5 text-xs">
                <div>
                  <span className="block text-[10px] uppercase text-terminal-muted">
                    Net PnL
                  </span>
                  <span
                    className={`font-mono text-base font-bold ${
                      trade.net_pnl >= 0 ? "text-profit" : "text-loss"
                    }`}
                  >
                    {formatCurrency(trade.net_pnl, currency, true)}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-terminal-muted">
                    Volume
                  </span>
                  <span className="font-mono text-base font-semibold">
                    {trade.volume.toFixed(2)} lots
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-terminal-muted">
                    Ouverture
                  </span>
                  <span className="font-mono">{formatPrice(trade.open_price)}</span>
                  <span className="block text-[11px] text-terminal-muted">
                    {formatDateTime(trade.open_time)}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-terminal-muted">
                    Clôture
                  </span>
                  <span className="font-mono">{formatPrice(trade.close_price)}</span>
                  <span className="block text-[11px] text-terminal-muted">
                    {formatDateTime(trade.close_time)}
                  </span>
                </div>
                <div className="col-span-2 flex justify-between border-t border-terminal-border/70 pt-2 font-mono text-[11px] text-terminal-muted">
                  <span>Brut: {formatCurrency(trade.gross_profit, currency, true)}</span>
                  <span>Swap: {formatCurrency(trade.swap, currency, true)}</span>
                  <span>Comm.: {formatCurrency(trade.commission, currency, true)}</span>
                </div>
              </div>

              {/* Gestion du risque (R:R) */}
              <section className="space-y-3 rounded-xl border border-terminal-border bg-terminal-bg p-3.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-terminal-muted">
                    Gestion du risque (R:R)
                  </h3>
                  <div className="flex items-center gap-2 font-mono text-xs">
                    <span className="rounded bg-terminal-elevated px-2 py-0.5 text-terminal-text">
                      R:R prévu :{" "}
                      {trade.planned_rr !== null
                        ? `1:${trade.planned_rr.toFixed(2)}`
                        : "—"}
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 font-bold ${
                        trade.realized_r === null
                          ? "bg-terminal-elevated text-terminal-muted"
                          : trade.realized_r > 0
                            ? "bg-profit/15 text-profit"
                            : trade.realized_r < 0
                              ? "bg-loss/15 text-loss"
                              : "bg-terminal-elevated text-terminal-muted"
                      }`}
                    >
                      {trade.realized_r !== null
                        ? `${trade.realized_r > 0 ? "+" : ""}${trade.realized_r.toFixed(2)}R`
                        : "—"}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <label className="block text-[11px] text-terminal-muted">
                    SL initial
                    <input
                      type="number"
                      step="any"
                      value={initialSlInput}
                      onChange={(e) => setInitialSlInput(e.target.value)}
                      placeholder="Prix SL"
                      className="mt-1 h-8 w-full rounded-lg border border-terminal-border bg-terminal-panel px-2 font-mono text-xs text-terminal-text focus:border-accent focus:outline-none"
                    />
                  </label>
                  <label className="block text-[11px] text-terminal-muted">
                    Take Profit
                    <input
                      type="number"
                      step="any"
                      value={takeProfitInput}
                      onChange={(e) => setTakeProfitInput(e.target.value)}
                      placeholder="Prix TP"
                      className="mt-1 h-8 w-full rounded-lg border border-terminal-border bg-terminal-panel px-2 font-mono text-xs text-terminal-text focus:border-accent focus:outline-none"
                    />
                  </label>
                  <label className="block text-[11px] text-terminal-muted">
                    Risque ({currency})
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={riskAmountInput}
                      onChange={(e) => setRiskAmountInput(e.target.value)}
                      placeholder="Auto depuis SL"
                      className="mt-1 h-8 w-full rounded-lg border border-terminal-border bg-terminal-panel px-2 font-mono text-xs text-terminal-text focus:border-accent focus:outline-none"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-profit">
                    {riskFeedback ?? ""}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleSaveRisk()}
                    disabled={savingRisk}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-accent/60 bg-accent/15 px-3 text-xs font-semibold text-accent transition hover:bg-accent/25 disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingRisk ? "Calcul..." : "Mettre à jour R:R"}
                  </button>
                </div>
              </section>

              {/* Notes & Tags */}
              <section className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-terminal-muted">
                  Notes de structure &amp; Tags
                </h3>

                <div className="flex flex-wrap gap-1.5">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-md bg-accent/15 px-2 py-0.5 text-xs font-medium text-accent"
                    >
                      {tag}
                      <button
                        type="button"
                        onClick={() => removeTag(tag)}
                        className="hover:text-terminal-text"
                        aria-label={`Supprimer le tag ${tag}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={handleTagKeyDown}
                    placeholder="Ajouter un tag (ex. BOS, London, FVG)..."
                    className="h-8 flex-1 rounded-lg border border-terminal-border bg-terminal-bg px-2.5 text-xs text-terminal-text placeholder:text-terminal-muted/70 focus:border-accent focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addTag}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-terminal-border bg-terminal-elevated px-2.5 text-xs text-terminal-text hover:border-accent"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tag
                  </button>
                </div>

                <textarea
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Contexte HTF, prise de liquidité, gestion du trade, discipline..."
                  className="w-full rounded-lg border border-terminal-border bg-terminal-bg p-2.5 text-xs text-terminal-text placeholder:text-terminal-muted/70 focus:border-accent focus:outline-none"
                />

                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-profit">
                    {saveFeedback ?? ""}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleSaveNotes()}
                    disabled={savingNotes}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingNotes ? "Enregistrement..." : "Enregistrer"}
                  </button>
                </div>
              </section>

              {/* Captures d'écran */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-terminal-muted">
                    Journal de captures ({trade.screenshots.length})
                  </h3>
                  <span className="inline-flex items-center gap-1 text-[11px] text-terminal-muted">
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    Ctrl+V actif
                  </span>
                </div>

                <input
                  type="text"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Légende optionnelle pour la prochaine capture..."
                  className="h-8 w-full rounded-lg border border-terminal-border bg-terminal-bg px-2.5 text-xs text-terminal-text placeholder:text-terminal-muted/70 focus:border-accent focus:outline-none"
                />

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-center transition ${
                    isDragging
                      ? "border-accent bg-accent/10"
                      : "border-terminal-border bg-terminal-bg/60 hover:border-terminal-muted"
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files) {
                        void handleUploadFiles(e.target.files);
                        e.target.value = "";
                      }
                    }}
                  />
                  {uploading ? (
                    <Loader2 className="h-6 w-6 animate-spin text-accent" />
                  ) : (
                    <ImagePlus className="h-6 w-6 text-terminal-muted" />
                  )}
                  <p className="mt-1.5 text-xs font-medium text-terminal-text">
                    Cliquer, glisser-déposer ou coller (Ctrl+V)
                  </p>
                  <p className="text-[11px] text-terminal-muted">
                    PNG, JPG ou WEBP — 15 Mo maximum
                  </p>
                </div>

                {trade.screenshots.length > 0 && (
                  <div className="grid grid-cols-2 gap-3">
                    {trade.screenshots.map((shot) => {
                      const url = shotUrls[shot.id];
                      return (
                        <div
                          key={shot.id}
                          className="group overflow-hidden rounded-xl border border-terminal-border bg-terminal-bg"
                        >
                          <div className="relative aspect-video bg-slate-950">
                            {url ? (
                              <img
                                src={url}
                                alt={shot.caption || shot.filename}
                                onClick={() => setZoomedShot({ record: shot, url })}
                                className="h-full w-full cursor-zoom-in object-cover transition group-hover:scale-[1.02]"
                              />
                            ) : (
                              <div className="flex h-full items-center justify-center text-[11px] text-terminal-muted">
                                Chargement...
                              </div>
                            )}
                            <div className="absolute right-1.5 top-1.5 flex gap-1 opacity-0 transition group-hover:opacity-100">
                              {url && (
                                <button
                                  type="button"
                                  onClick={() => setZoomedShot({ record: shot, url })}
                                  className="rounded-md bg-slate-950/80 p-1 text-terminal-text hover:text-accent"
                                  title="Agrandir"
                                >
                                  <Maximize2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleDeleteScreenshot(shot.id)}
                                className="rounded-md bg-slate-950/80 p-1 text-terminal-text hover:text-loss"
                                title="Supprimer la capture"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                          <div className="px-2.5 py-1.5">
                            <p className="truncate text-[11px] text-terminal-text">
                              {shot.caption || "Sans légende"}
                            </p>
                            <p className="text-[10px] text-terminal-muted">
                              {formatDateTime(shot.created_at)}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>

      {/* Lightbox plein écran */}
      {zoomedShot && (
        <div
          onClick={() => setZoomedShot(null)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 p-6 backdrop-blur-sm"
        >
          <div className="mb-3 flex w-full max-w-6xl items-center justify-between text-xs text-terminal-text">
            <span>{zoomedShot.record.caption || zoomedShot.record.filename}</span>
            <button
              type="button"
              onClick={() => setZoomedShot(null)}
              className="inline-flex items-center gap-1 rounded-lg bg-terminal-elevated px-2.5 py-1 hover:bg-terminal-border"
            >
              <X className="h-4 w-4" />
              Fermer (Échap)
            </button>
          </div>
          <img
            src={zoomedShot.url}
            alt={zoomedShot.record.caption || zoomedShot.record.filename}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] max-w-[92vw] rounded-lg border border-terminal-border object-contain shadow-2xl"
          />
        </div>
      )}
    </>
  );
}
