import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import * as XLSX from "xlsx";

const COL = "America/Bogota";

const fecha = (d: Date | string | null | undefined) =>
  d ? new Date(d).toLocaleString("es-CO", { timeZone: COL, dateStyle: "short", timeStyle: "short" }) : "";

const soloFecha = (d: Date | string | null | undefined) =>
  d ? new Date(d).toLocaleDateString("es-CO", { timeZone: COL }) : "";

const CONCEPTO: Record<string, string> = {
  PROCEDE: "Procede", NO_PROCEDE: "No procede", REQUIERE_AJUSTE: "Requiere ajuste",
};

const ESTADO_LLAMADO: Record<string, string> = {
  PENDIENTE: "Pendiente", EN_PROCESO: "En revisión",
  COMPLETADO: "Verificado", CANCELADO: "Cancelado",
};

// Minutos entre dos marcas, para los tiempos de atención
function minutos(a: Date | null, b: Date | null): number | "" {
  if (!a || !b) return "";
  const ms = new Date(b).getTime() - new Date(a).getTime();
  return ms >= 0 ? Math.round(ms / 60000) : "";
}

/**
 * Copia completa del sistema.
 *
 * ?formato=xlsx  libro de Excel con una hoja por tipo de registro, para
 *                consultar y archivar sin herramientas técnicas
 * ?adjuntos=1    incluye el contenido de las imágenes de verificación en
 *                el JSON. Pesa mucho, así que no viaja por defecto.
 */
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (session?.user?.role !== "ADMINISTRADOR") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const { searchParams } = req.nextUrl;
  const formato     = searchParams.get("formato") ?? "json";
  const conAdjuntos = searchParams.get("adjuntos") === "1";

  try {
    const [plans, history, requests, users, receivers,
           prestamos, verificaciones, llamados, auditoria] = await Promise.all([
      prisma.plan.findMany({
        orderBy: { radicado: "asc" },
        include: {
          receivedBy:    { select: { name: true } },
          registradoPor: { select: { name: true } },
        },
      }),
      prisma.history.findMany({
        orderBy: { createdAt: "desc" },
        include: {
          plan: { select: { radicado: true } },
          user: { select: { name: true, email: true } },
        },
      }),
      prisma.request.findMany({
        orderBy: { fechaSolicitud: "desc" },
        include: {
          plan: { select: { radicado: true } },
          user: { select: { name: true, email: true } },
        },
      }),
      prisma.user.findMany({
        select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true },
        orderBy: { name: "asc" },
      }),
      prisma.receiver.findMany({ orderBy: { name: "asc" } }),

      // Préstamos físicos a terceros
      prisma.prestamo.findMany({
        orderBy: { fechaEntrega: "desc" },
        include: {
          plan:         { select: { radicado: true, mutacion: true } },
          entregadoPor: { select: { name: true } },
          devueltoPor:  { select: { name: true } },
        },
      }),

      // Conceptos técnicos del digitalizador
      prisma.verificacion.findMany({
        orderBy: { createdAt: "desc" },
        include: {
          user:     { select: { name: true, email: true } },
          subsana:  { select: { createdAt: true, resultado: true } },
          adjuntos: conAdjuntos
            ? true
            : { select: { id: true, nombre: true, createdAt: true } },
          llamado:  {
            select: {
              createdAt: true, tomadoEn: true, finalizadoEn: true, formato: true,
              solicitante: { select: { name: true } },
              plan:        { select: { radicado: true } },
            },
          },
        },
      }),

      // Solicitudes de verificación desde ventanilla
      prisma.llamadoVerificacion.findMany({
        orderBy: { createdAt: "desc" },
        include: {
          solicitante:   { select: { name: true } },
          digitalizador: { select: { name: true } },
          plan:          { select: { radicado: true, mutacion: true } },
          verificacion:  { select: { resultado: true, cumple: true, observaciones: true } },
        },
      }),

      prisma.auditLog.findMany({
        orderBy: { createdAt: "desc" },
        include: { user: { select: { name: true, email: true } } },
      }),
    ]);

    const hoy = new Date().toISOString().slice(0, 10);

    const totales = {
      planos:         plans.length,
      historial:      history.length,
      solicitudes:    requests.length,
      prestamos:      prestamos.length,
      verificaciones: verificaciones.length,
      llamados:       llamados.length,
      usuarios:       users.length,
      receptores:     receivers.length,
      auditoria:      auditoria.length,
    };

    // ── Libro de Excel: una hoja por tipo de registro ──
    if (formato === "xlsx") {
      const libro = XLSX.utils.book_new();

      const hoja = (nombre: string, filas: Record<string, unknown>[]) => {
        const h = XLSX.utils.json_to_sheet(filas.length ? filas : [{ "Sin registros": "" }]);
        XLSX.utils.book_append_sheet(libro, h, nombre.slice(0, 31));
      };

      hoja("Resumen", [
        { Concepto: "Sistema",            Valor: "Gestor de Planos Catastrales — Catastro Montería" },
        { Concepto: "Copia generada",     Valor: fecha(new Date()) },
        { Concepto: "Generada por",       Valor: session.user.name ?? session.user.email ?? "" },
        { Concepto: "", Valor: "" },
        { Concepto: "Planos registrados",            Valor: totales.planos },
        { Concepto: "Movimientos de historial",      Valor: totales.historial },
        { Concepto: "Solicitudes de ejecutores",     Valor: totales.solicitudes },
        { Concepto: "Préstamos a terceros",          Valor: totales.prestamos },
        { Concepto: "Verificaciones de planos",      Valor: totales.verificaciones },
        { Concepto: "Solicitudes de verificación",   Valor: totales.llamados },
        { Concepto: "Usuarios",                      Valor: totales.usuarios },
        { Concepto: "Receptores",                    Valor: totales.receptores },
        { Concepto: "Registros de auditoría",        Valor: totales.auditoria },
      ]);

      hoja("Planos", plans.map((p) => ({
        Radicado: p.radicado,
        Trámite: p.mutacion,
        Estado: p.estado,
        "Fecha de ingreso": soloFecha(p.fechaIngreso),
        Formato: p.formato,
        "Número predial": p.predial ?? "",
        Propietario: p.propietario ?? "",
        "Vereda / Barrio": p.veredaBarrio ?? "",
        "Profesional responsable": p.profesionalResponsable ?? "",
        "Ubicación física": p.ubicacionFisica ?? "",
        "Recibido por": p.receivedBy?.name ?? "",
        "Registrado por": p.registradoPor?.name ?? "",
        Observaciones: p.observaciones ?? "",
        Inconsistencias: p.inconsistencias ?? "",
      })));

      hoja("Historial", history.map((h) => ({
        Fecha: fecha(h.createdAt),
        Radicado: h.plan?.radicado ?? "",
        Acción: h.accion,
        Detalle: h.detalles ?? "",
        Usuario: h.user?.name ?? h.user?.email ?? "",
      })));

      hoja("Prestamos", prestamos.map((p) => ({
        Radicado: p.plan?.radicado ?? "",
        Trámite: p.plan?.mutacion ?? "",
        "Entregado a": p.nombreReceptor,
        Entidad: p.entidad,
        Cargo: p.cargo,
        Motivo: p.motivo,
        Teléfono: p.telefono ?? "",
        "Fecha de entrega": fecha(p.fechaEntrega),
        "Fecha de devolución": fecha(p.fechaDevolucion),
        "Días fuera": p.fechaDevolucion
          ? Math.round((new Date(p.fechaDevolucion).getTime() - new Date(p.fechaEntrega).getTime()) / 86_400_000)
          : "Sin devolver",
        "Entregado por": p.entregadoPor?.name ?? "",
        "Recibido en devolución por": p.devueltoPor?.name ?? "",
        Observaciones: p.observaciones ?? "",
      })));

      hoja("Verificaciones", verificaciones.map((v) => ({
        Fecha: fecha(v.createdAt),
        FMI: v.fmi ?? "",
        "Radicado anotado": v.radicado ?? "",
        "Radicado del plano": v.llamado?.plan?.radicado ?? "",
        Concepto: CONCEPTO[v.resultado ?? ""] ?? (v.cumple ? "Procede" : "No procede"),
        Observación: v.observaciones ?? "",
        "Verificó": v.user?.name ?? "",
        "Solicitó": v.llamado?.solicitante?.name ?? "",
        Formato: v.llamado?.formato ?? "",
        "Hora de recepción": fecha(v.llamado?.tomadoEn),
        "Hora de cierre": fecha(v.llamado?.finalizadoEn),
        "Minutos de revisión": minutos(v.llamado?.tomadoEn ?? null, v.llamado?.finalizadoEn ?? null),
        "Minutos de espera": minutos(v.llamado?.createdAt ?? null, v.llamado?.tomadoEn ?? null),
        "Subsana observación del": soloFecha(v.subsana?.createdAt),
        "Archivos adjuntos": v.adjuntos.map((a) => a.nombre).join(" · ") || (v.imagenNombre ?? ""),
      })));

      hoja("Solicitudes verificacion", llamados.map((l) => ({
        "Registrada": fecha(l.createdAt),
        Radicado: l.radicado ?? "",
        FMI: l.fmi ?? "",
        "Derecho de petición": l.esDerechoPeticion ? "Sí" : "No",
        Estado: ESTADO_LLAMADO[l.estado] ?? l.estado,
        Formato: l.formato ?? "",
        Solicitó: l.solicitante?.name ?? "",
        Atendió: l.digitalizador?.name ?? "",
        "Tomada": fecha(l.tomadoEn),
        "Cerrada": fecha(l.finalizadoEn),
        Concepto: l.verificacion
          ? (CONCEPTO[l.verificacion.resultado ?? ""] ?? (l.verificacion.cumple ? "Procede" : "No procede"))
          : "",
        "Plano radicado": l.plan?.radicado ?? "",
        Nota: l.nota ?? "",
      })));

      hoja("Solicitudes de planos", requests.map((r) => ({
        Fecha: fecha(r.fechaSolicitud),
        Radicado: r.plan?.radicado ?? "",
        Solicitante: r.user?.name ?? r.user?.email ?? "",
        Estado: r.estado,
        "Fecha de entrega": fecha(r.fechaEntrega),
        "Fecha de devolución": fecha(r.fechaDevolucion),
        Observaciones: r.observaciones ?? "",
      })));

      hoja("Usuarios", users.map((u) => ({
        Nombre: u.name ?? "",
        Correo: u.email ?? "",
        Rol: u.role,
        Estado: u.isActive ? "Activo" : "Bloqueado",
        "Creado el": soloFecha(u.createdAt),
      })));

      hoja("Receptores", receivers.map((r) => ({
        Nombre: r.name,
        "Creado el": soloFecha(r.createdAt),
      })));

      hoja("Auditoria", auditoria.map((a) => ({
        Fecha: fecha(a.createdAt),
        Acción: a.action,
        "Tipo de registro": a.entityType,
        "Id del registro": a.entityId,
        "Realizado por": a.user?.name ?? a.user?.email ?? "",
        Detalle: a.newData ?? "",
      })));

      const buffer = XLSX.write(libro, { type: "buffer", bookType: "xlsx" });

      return new NextResponse(buffer, {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="archivo-catastro-${hoy}.xlsx"`,
        },
      });
    }

    // ── JSON: copia íntegra, para poder reconstruir el sistema ──
    const backup = {
      generado: new Date().toISOString(),
      generadoPor: session.user.name ?? session.user.email ?? null,
      sistema: "Gestor de Planos Catastrales — Catastro Montería",
      incluyeAdjuntos: conAdjuntos,
      totales,
      planos: plans,
      historial: history,
      solicitudes: requests,
      prestamos,
      verificaciones,
      llamadosVerificacion: llamados,
      usuarios: users,
      receptores: receivers,
      auditoria,
    };

    return new NextResponse(JSON.stringify(backup, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="respaldo-catastro-${hoy}${conAdjuntos ? "-con-adjuntos" : ""}.json"`,
      },
    });
  } catch (error) {
    console.error("Error generando el respaldo:", error);
    return NextResponse.json({ error: "No se pudo generar el respaldo" }, { status: 500 });
  }
}
