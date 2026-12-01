import React from "react";
import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { DriverStatusActions, WorkflowResult, WorkerNotifications } from "../apps/web/components/workflow-controls";

test("driver controls follow the allowed shipment state transitions", () => {
  for (const [status, start, deliver] of [
    ["CREATED", false, false], ["READY", true, false], ["IN_TRANSIT", false, true],
    ["DELAYED", true, true], ["DELIVERED", false, false]
  ] as const) {
    const html = renderToStaticMarkup(<DriverStatusActions status={status} pending={false} onChange={() => {}}/>);
    const controls = [...html.matchAll(/<button([^>]*)>([^<]+)<\/button>/g)];
    assert.equal(controls.length, 2);
    assert.equal(!controls[0][1].includes("disabled="), start, status);
    assert.equal(!controls[1][1].includes("disabled="), deliver, status);
  }
  const pending = renderToStaticMarkup(<DriverStatusActions status="READY" pending onChange={() => {}}/>);
  assert.equal((pending.match(/disabled=""/g) ?? []).length, 2);
});

test("workflow results display returned route, ETA and GPS values", () => {
  const route = renderToStaticMarkup(<WorkflowResult kind="route" response={{data:{route:{distance_km:4.56,estimated_minutes:12,route:[
    {stop_id:"first",leg_km:1.25,arrival:"2026-12-02T12:00:00Z"},
    {stop_id:"second",leg_km:3.31,arrival:"2026-12-02T12:12:00Z"}
  ]}}}}/>);
  assert.match(route,/4\.56 km/); assert.match(route,/12\.00 min/);
  assert.match(route,/Stop sequence/);
  assert.match(route,/Stop 1">1\.25 km leg.*Stop 2">3\.31 km leg/);
  const eta = renderToStaticMarkup(<WorkflowResult kind="eta" response={{data:{distance_km:2,estimated_minutes:8}}}/>);
  assert.match(eta,/Estimated arrival/); assert.match(eta,/8\.00 min/);
  const location = renderToStaticMarkup(<WorkflowResult kind="location" response={{data:{latitude:12.97,longitude:77.59}}}/>);
  assert.match(location,/12\.97/); assert.match(location,/77\.59/);
  assert.match(renderToStaticMarkup(<WorkflowResult kind="location" response={{data:null}}/>), /No current tracking data available/);
});

test("worker panel reports real notification states without claiming unverified delivery", () => {
  const html = renderToStaticMarkup(<WorkerNotifications records={[{id:"a",template:"shipment.delivered",status:"SENT"},{id:"b",template:"shipment.in_transit",status:"PENDING"}]} loading={false} refresh={() => {}}/>);
  assert.match(html,/shipment.delivered/); assert.match(html,/SENT/); assert.match(html,/PENDING/);
  assert.match(renderToStaticMarkup(<WorkerNotifications records={[]} loading={false} error="Service unavailable" refresh={() => {}}/>), /role="alert"/);
});
