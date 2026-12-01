export type MapShipment = {
  id: string;
  reference: string;
  stops?: { latitude: number; longitude: number }[];
  gpsProjection?: { latitude: number; longitude: number } | null;
};

type Point = { lat: number; lon: number; label: string; kind: "vehicle" | "stop" };

export function DispatcherMap({ shipments, selectedId }: { shipments: MapShipment[]; selectedId?: string }) {
  const selected = shipments.find(shipment => shipment.id === selectedId) ?? shipments[0];
  const points: Point[] = shipments.flatMap(shipment => [
    ...(shipment.gpsProjection ? [{ lat: shipment.gpsProjection.latitude, lon: shipment.gpsProjection.longitude, label: `${shipment.reference} live position`, kind: "vehicle" as const }] : []),
    ...(shipment.id === selected?.id ? (shipment.stops ?? []).map((stop, index) => ({ lat: stop.latitude, lon: stop.longitude, label: `${shipment.reference} stop ${index + 1}`, kind: "stop" as const })) : []),
  ]);
  const minLat = Math.min(...points.map(point => point.lat), 12.85);
  const maxLat = Math.max(...points.map(point => point.lat), 13.05);
  const minLon = Math.min(...points.map(point => point.lon), 77.45);
  const maxLon = Math.max(...points.map(point => point.lon), 77.7);
  const project = (point: Point) => ({ x: 36 + ((point.lon - minLon) / (maxLon - minLon || 1)) * 528, y: 24 + (1 - (point.lat - minLat) / (maxLat - minLat || 1)) * 208 });
  const selectedStops = points.filter(point => point.kind === "stop");
  const currentPositions = points.filter(point => point.kind === "vehicle");
  const routePoints = [...currentPositions.slice(0, 1), ...selectedStops].map(project).map(point => `${point.x},${point.y}`).join(" ");
  return <section className="rounded-xl bg-white p-5 shadow-sm" aria-label="Dispatcher route map">
    <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">Live fleet and selected route</h2><span className="text-xs text-slate-500">Synthetic coordinates</span></div>
    <svg className="h-64 w-full rounded-lg border bg-slate-50" viewBox="0 0 600 260" role="img" aria-label="Map showing current fleet positions and selected shipment stops">
      <defs><pattern id="map-grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M 40 0 L 0 0 0 40" fill="none" stroke="#dbe4ee" strokeWidth="1"/></pattern></defs>
      <rect width="600" height="260" fill="url(#map-grid)" />
      {routePoints && <polyline points={routePoints} fill="none" stroke="#2563eb" strokeWidth="3" strokeDasharray="7 5"/>}
      {currentPositions.map((point,index)=>{const p=project(point);return <g key={`${point.label}-${index}`}><title>{point.label}</title><circle cx={p.x} cy={p.y} r="9" fill="#0f766e" stroke="white" strokeWidth="3"/><text x={p.x+12} y={p.y+4} fontSize="11" fill="#0f172a">{point.label}</text></g>;})}
      {selectedStops.map((point,index)=>{const p=project(point);return <g key={`${point.label}-${index}`}><title>{point.label}</title><circle cx={p.x} cy={p.y} r="7" fill="#f59e0b" stroke="white" strokeWidth="3"/><text x={p.x+10} y={p.y+4} fontSize="11" fill="#0f172a">{point.label}</text></g>;})}
      {!points.length&&<text x="300" y="132" textAnchor="middle" fontSize="14" fill="#64748b">No active positions yet · route stops appear when a shipment is selected</text>}
    </svg>
  </section>;
}
