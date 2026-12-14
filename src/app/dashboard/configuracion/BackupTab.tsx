"use client";

import { useState } from "react";
import { Download, DatabaseBackup, ShieldCheck, FileSpreadsheet, Paperclip } from "lucide-react";

type Descarga = "xlsx" | "json" | "json-adjuntos";

export default function BackupTab() {
  const [cargando, setCargando] = useState<Descarga | null>(null);

  const descargar = async (tipo: Descarga) => {
    setCargando(tipo);
    try {
      const query =
        tipo === "xlsx"          ? "?formato=xlsx" :
        tipo === "json-adjuntos" ? "?adjuntos=1"   : "";

      const res = await fetch(`/api/admin/backup${query}`);
      if (!res.ok) throw new Error("respuesta no válida");

      const blob = await res.blob();
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement("a");
      const cd   = res.headers.get("Content-Disposition") ?? "";
      a.href = url;
      a.download = cd.match(/filename="(.+?)"/)?.[1] ?? "respaldo-catastro";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      alert("No se pudo generar el respaldo. Si incluiste los adjuntos, prueba sin ellos: el archivo puede ser demasiado grande.");
    } finally {
      setCargando(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Respaldo de Datos</h3>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Copia de todo lo registrado en el sistema: planos, movimientos, préstamos,
          verificaciones, solicitudes, usuarios y auditoría.
        </p>
      </div>

      {/* Excel: lo que la oficina puede consultar sin herramientas técnicas */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-6 flex flex-col sm:flex-row items-start sm:items-center gap-5">
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 shrink-0">
          <FileSpreadsheet className="h-7 w-7 text-emerald-600 dark:text-emerald-400" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-slate-900 dark:text-slate-100">
            Archivo en Excel <span className="text-xs font-normal text-emerald-700 dark:text-emerald-400">— recomendado para archivar</span>
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
            Un libro con una hoja por tipo de registro, con fechas y nombres ya legibles.
            Se abre en cualquier computador, sin depender del sistema ni de quien lo programó.
          </p>
        </div>
        <button
          onClick={() => descargar("xlsx")}
          disabled={cargando !== null}
          className="shrink-0 inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-medium text-sm transition-colors disabled:opacity-60"
        >
          <Download className="h-4 w-4" />
          {cargando === "xlsx" ? "Generando…" : "Descargar Excel"}
        </button>
      </div>

      {/* JSON: copia íntegra para poder reconstruir el sistema */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-6 flex flex-col sm:flex-row items-start sm:items-center gap-5">
        <div className="p-3 rounded-xl bg-marca-50 dark:bg-marca-900/30 shrink-0">
          <DatabaseBackup className="h-7 w-7 text-marca-700 dark:text-marca-400" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-slate-900 dark:text-slate-100">Copia técnica completa</p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
            Todos los datos tal como están guardados, con sus relaciones intactas.
            Es la que permite reconstruir el sistema si hiciera falta.
          </p>
        </div>
        <button
          onClick={() => descargar("json")}
          disabled={cargando !== null}
          className="shrink-0 inline-flex items-center gap-2 px-5 py-2.5 bg-marca-700 hover:bg-marca-800 text-white rounded-xl font-medium text-sm transition-colors disabled:opacity-60"
        >
          <Download className="h-4 w-4" />
          {cargando === "json" ? "Generando…" : "Descargar JSON"}
        </button>
      </div>

      {/* Adjuntos: pesado, por eso va aparte */}
      <div className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-900/15 p-6 flex flex-col sm:flex-row items-start sm:items-center gap-5">
        <div className="p-3 rounded-xl bg-amber-100 dark:bg-amber-900/40 shrink-0">
          <Paperclip className="h-7 w-7 text-amber-600 dark:text-amber-400" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-slate-900 dark:text-slate-100">Copia con las imágenes adjuntas</p>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
            Lo mismo que la copia técnica, más las imágenes de respaldo de cada verificación.
            Es la única que conserva esas evidencias, pero pesa mucho más y puede tardar.
            Descárgala desde un computador, no desde el teléfono.
          </p>
        </div>
        <button
          onClick={() => descargar("json-adjuntos")}
          disabled={cargando !== null}
          className="shrink-0 inline-flex items-center gap-2 px-5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-medium text-sm transition-colors disabled:opacity-60"
        >
          <Download className="h-4 w-4" />
          {cargando === "json-adjuntos" ? "Generando…" : "Con imágenes"}
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 p-5 flex gap-4">
        <ShieldCheck className="h-6 w-6 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm">Para conservar el archivo a largo plazo</p>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
            Descarga las tres copias y guárdalas en <strong>dos lugares distintos</strong> — por ejemplo
            una carpeta institucional y un disco externo. La base de datos en la nube conserva
            respaldos automáticos de pocos días: sirven ante un error reciente, no para archivar años.
          </p>
        </div>
      </div>
    </div>
  );
}
