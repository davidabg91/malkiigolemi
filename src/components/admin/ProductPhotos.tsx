"use client";

import { ChevronLeft, ChevronRight, ImagePlus, Loader2, Star, X } from "lucide-react";
import { useId, useState } from "react";
import { MAX_IMAGE_MB, MAX_PHOTOS } from "@/lib/listing";
import { shrinkImage } from "@/lib/shrink-image";

export type FormPhoto = {
  key: string;
  /** What is shown here: the stored photo, or the chosen file itself until it is sent. */
  src: string;
  /** The stored photo's address; missing until the file is sent. */
  url?: string;
  /** Sent from this form, so not one of the product's own yet. */
  added?: boolean;
  file?: File;
};

/**
 * The product's photos in the product form: several can be chosen at once, the first is the main one (the one in the
 * catalogue), the rest are seen on the product's page. The files are sent when the form is saved (see ProductForm).
 */
export function ProductPhotos({
  photos,
  onChange,
  onBusy,
  disabled,
}: {
  photos: FormPhoto[];
  onChange: (change: (photos: FormPhoto[]) => FormPhoto[]) => void;
  onBusy: (busy: boolean) => void;
  disabled: boolean;
}) {
  const uid = useId();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const room = MAX_PHOTOS - photos.length;

  const add = async (files: File[]) => {
    if (files.length === 0) return;
    const problems = files.length > room ? [`Продуктът може да има най-много ${MAX_PHOTOS} снимки, затова ${files.length - room === 1 ? "една не е добавена" : `${files.length - room} не са добавени`}.`] : [];
    setError("");
    setWorking(true);
    onBusy(true);
    // One after another: a phone has no memory for ten large photos at once.
    for (const file of files.slice(0, room)) {
      const result = await shrinkImage(file);
      if (!result.ok) {
        problems.push(`${file.name}: ${result.error}`);
        continue;
      }
      const src = URL.createObjectURL(result.file);
      onChange((list) => [...list, { key: src, src, file: result.file }]);
    }
    setError(problems.join(" "));
    setWorking(false);
    onBusy(false);
  };

  const move = (from: number, to: number) =>
    onChange((list) => {
      const next = [...list];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });

  const remove = (photo: FormPhoto) => {
    if (photo.file) URL.revokeObjectURL(photo.src);
    onChange((list) => list.filter((p) => p.key !== photo.key));
  };

  const small = "grid h-9 flex-1 place-items-center rounded-lg bg-sand transition hover:bg-line disabled:opacity-30";

  return (
    <div>
      <p id={`${uid}-title`} className="mb-1.5 flex items-center justify-between gap-2 text-sm font-medium">
        Снимки на продукта
        <span className="font-normal tabular-nums text-ink-soft">
          {photos.length} от {MAX_PHOTOS}
        </span>
      </p>

      {photos.length > 0 && (
        <ul aria-labelledby={`${uid}-title`} className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-2">
          {photos.map((p, i) => (
            <li key={p.key} className={`rounded-2xl border p-1.5 ${i === 0 ? "border-forest" : "border-line"}`}>
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- admin uploads are served as-is */}
                <img src={p.src} alt={`Снимка ${i + 1}`} className="aspect-square w-full rounded-xl bg-sand object-contain" />
                {i === 0 && <span className="absolute left-1.5 top-1.5 rounded-full bg-ink px-2 py-0.5 text-xs font-semibold text-cream">Основна</span>}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => remove(p)}
                  aria-label={`Премахни снимка ${i + 1}`}
                  className="absolute right-1 top-1 grid h-9 w-9 place-items-center rounded-full bg-paper/90 shadow-soft transition hover:bg-tomato hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </div>
              {photos.length > 1 && (
                <div className="mt-1.5 flex gap-1">
                  <button type="button" disabled={disabled || i === 0} onClick={() => move(i, i - 1)} aria-label={`Премести снимка ${i + 1} напред`} title="По-напред" className={small}>
                    <ChevronLeft className="h-4 w-4" aria-hidden />
                  </button>
                  <button type="button" disabled={disabled || i === 0} onClick={() => move(i, 0)} aria-label={`Направи снимка ${i + 1} основна`} title="Направи основна" className={small}>
                    <Star className={`h-4 w-4 ${i === 0 ? "fill-current" : ""}`} aria-hidden />
                  </button>
                  <button
                    type="button"
                    disabled={disabled || i === photos.length - 1}
                    onClick={() => move(i, i + 1)}
                    aria-label={`Премести снимка ${i + 1} назад`}
                    title="По-назад"
                    className={small}
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {room > 0 && (
        <label
          className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line px-4 py-3 text-sm font-semibold transition hover:border-ink has-[:focus-visible]:border-ink ${disabled || working ? "pointer-events-none opacity-50" : ""}`}
        >
          <ImagePlus className="h-5 w-5" aria-hidden />
          {photos.length ? "Добави още снимки" : "Добави снимки"}
          <input
            type="file"
            multiple
            disabled={disabled || working}
            accept="image/jpeg,image/png,image/webp,image/avif"
            className="sr-only"
            aria-describedby={`${uid}-hint`}
            onChange={(e) => {
              const files = Array.from(e.currentTarget.files ?? []);
              // Emptied, so the same file can be chosen again after it was removed.
              e.currentTarget.value = "";
              void add(files);
            }}
          />
        </label>
      )}
      <p id={`${uid}-hint`} className="mt-1.5 text-xs text-ink-soft">
        Може да избереш няколко наведнъж, до {MAX_IMAGE_MB} MB всяка. Основната се вижда в каталога, а останалите в страницата на продукта. Без снимка се показва илюстрацията.
      </p>
      {working && (
        <p role="status" className="mt-1.5 flex items-center gap-2 text-sm text-ink-soft">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Снимките се обработват…
        </p>
      )}
      {error && (
        <p role="alert" className="mt-1.5 text-sm font-medium text-tomato">
          {error}
        </p>
      )}
    </div>
  );
}
