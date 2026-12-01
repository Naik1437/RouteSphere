import React from "react";

const control = "inline-flex w-full items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";

export function DriverStatusActions({ status, pending, onChange }: { status: string; pending: boolean; onChange: (status: "IN_TRANSIT" | "DELIVERED") => void }) {
  return <div className="space-y-2">
    <button type="button" className={control} disabled={pending || !["READY", "DELAYED"].includes(status)} onClick={() => onChange("IN_TRANSIT")}>Start transit</button>
    <button type="button" className={control} disabled={pending || !["IN_TRANSIT", "DELAYED"].includes(status)} onClick={() => onChange("DELIVERED")}>Complete delivery</button>
    <p className="text-xs text-slate-500">Upload proof of delivery before completing the shipment.</p>
  </div>;
}

type RecordValue = Record<string, unknown>;
function object(value: unknown): RecordValue | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : undefined;
}
function number(value: unknown, suffix = "") {
  return typeof value === "number" && Number.isFinite(value) ? `${value.toFixed(2)}${suffix}` : "Unavailable";
}

function RouteStops({ stops }: { stops: unknown }) {
  if (!Array.isArray(stops)) return null;
  if (!stops.length) return <p className="mt-2 text-xs">No stops in this route.</p>;
  return <>
    <h4 className="mt-3 text-xs font-semibold">Stop sequence</h4>
    <ol className="mt-1 list-decimal space-y-1 pl-5 text-xs">
      {stops.map((entry, index) => {
        const stop = object(entry);
        const arrival = typeof stop?.arrival === "string" ? new Date(stop.arrival) : null;
        return <li key={index} aria-label={`Stop ${index + 1}`}>
          {number(stop?.leg_km, " km")} leg
          {arrival && !Number.isNaN(arrival.getTime()) ? <> · Arrival {arrival.toLocaleString()}</> : null}
        </li>;
      })}
    </ol>
  </>;
}
export type WorkflowResultKind = "route" | "eta" | "location";
export function WorkflowResult({ kind, response }: { kind: WorkflowResultKind; response: unknown }) {
  const data = object(object(response)?.data);
  const value = kind === "route" ? object(data?.route) : data;
  const title = kind === "route" ? "Optimized route" : kind === "eta" ? "Estimated arrival" : "Latest shipment position";
  return <section aria-label={title} className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm">
    <h3 className="font-semibold text-blue-900">{title}</h3>
    {value ? kind === "location" ? <dl className="mt-2 grid gap-1 text-xs"><div>Latitude: {number(value.latitude)}</div><div>Longitude: {number(value.longitude)}</div><div>Recorded: {typeof value.occurredAt === "string" ? new Date(value.occurredAt).toLocaleString() : "Unavailable"}</div></dl> : <dl className="mt-2 grid gap-1 text-xs"><div>Distance: {number(value.distance_km, " km")}</div><div>Estimated duration: {number(value.estimated_minutes, " min")}</div>{kind === "eta" && typeof value.estimated_arrival === "number" ? <div>Arrival: {new Date(value.estimated_arrival * 1000).toLocaleString()}</div> : null}<div>Approximate calculation; no live traffic or road-network routing.</div></dl> : <p className="mt-2 text-xs">No current tracking data available.</p>}
    {kind === "route" && value ? <RouteStops stops={value.route} /> : null}
  </section>;
}

export type NoticeRecord = { id: string; template: string; status: string; sentAt?: string | null };
export function WorkerNotifications({ records, loading, error, refresh }: { records: NoticeRecord[]; loading: boolean; error?: string; refresh: () => void }) {
  return <section aria-label="Background notifications" className="mt-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="flex items-center justify-between gap-3"><h2 className="font-semibold text-slate-900">Background notifications</h2><button type="button" className="rounded-lg border border-slate-200 px-3 py-2 text-xs" onClick={refresh}>Refresh notifications</button></div>
    <p className="mt-1 text-xs text-slate-500">Persistent delivery status for simulated notification jobs.</p>
    {loading ? <p className="mt-3 text-xs">Loading notifications...</p> : error ? <p role="alert" className="mt-3 text-xs text-rose-700">{error}</p> : records.length ? <ul className="mt-3 divide-y divide-slate-100">{records.slice(0, 8).map(row => <li key={row.id} className="flex items-center justify-between gap-3 py-2 text-xs"><span>{row.template}{row.sentAt ? <span className="ml-2 text-slate-500">{new Date(row.sentAt).toLocaleString()}</span> : null}</span><strong className={row.status === "SENT" ? "text-emerald-700" : row.status === "FAILED" ? "text-rose-700" : "text-amber-700"}>{row.status}</strong></li>)}</ul> : <p className="mt-3 text-xs">No notification records yet.</p>}
  </section>;
}
