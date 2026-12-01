from datetime import datetime, timedelta, timezone
import os
from time import perf_counter
from typing import Optional
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field, model_validator
from math import asin, cos, radians, sin, sqrt
app=FastAPI(title="RouteSphere Route Optimization",version="0.1.0")
def _require_service_token(value):
    """Refuse to start on Vercel without a strong, non-default internal service token."""
    if os.getenv("VERCEL") == "1" and (not value or len(value) < 32 or "change_me" in value or "local_only" in value):
        raise RuntimeError("Required cloud configuration missing or unsafe: INTERNAL_SERVICE_TOKEN")
    return value

SERVICE_TOKEN=_require_service_token(os.getenv("INTERNAL_SERVICE_TOKEN", "local_service_token_change_me"))
class Stop(BaseModel):
    id:str
    latitude:float=Field(ge=-90,le=90)
    longitude:float=Field(ge=-180,le=180)
    weight_kg:float=Field(ge=0)
    window_start:Optional[datetime]=None
    window_end:Optional[datetime]=None
    service_minutes:int=Field(default=0,ge=0,le=1440)
    @model_validator(mode="after")
    def validate_window(self):
        for name in ("window_start", "window_end"):
            value = getattr(self, name)
            if value is not None and (value.tzinfo is None or value.utcoffset() is None):
                raise ValueError(f"{name} must include a timezone")
        if self.window_start and self.window_end and self.window_start > self.window_end:
            raise ValueError("window_start must not be after window_end")
        return self
class OptimizeRequest(BaseModel):
    origin_lat:float=Field(ge=-90,le=90)
    origin_lon:float=Field(ge=-180,le=180)
    stops:list[Stop]=Field(max_length=200)
    capacity_kg:float=Field(gt=0)
    average_speed_kmh:float=Field(default=35,gt=0,le=150)
    start_at:datetime=Field(default_factory=lambda:datetime.now(timezone.utc))
    @model_validator(mode="after")
    def timezone_required(self):
        if self.start_at.tzinfo is None or self.start_at.utcoffset() is None:
            raise ValueError("start_at must include a timezone")
        return self
def distance(a,b,c,d):
    radius=6371.0088; p=radians(c-a); q=radians(d-b); x=sin(p/2)**2+cos(radians(a))*cos(radians(c))*sin(q/2)**2
    return 2*radius*asin(sqrt(x))*1.25
@app.get("/health/live")
def live():return {"status":"ok"}
@app.get("/health/ready")
def ready():return {"status":"ready"}
@app.post("/v1/optimize")
def optimize(request:OptimizeRequest, authorization: Optional[str]=Header(default=None)):
    if authorization != f"Bearer {SERVICE_TOKEN}": raise HTTPException(status_code=401,detail="Service authentication required")
    started=perf_counter()
    remaining=request.stops.copy(); route=[]; infeasible=[]; lat=request.origin_lat; lon=request.origin_lon; now=request.start_at; load=0.0; total=0.0
    while remaining:
        candidates=[]
        for stop in remaining:
            if load+stop.weight_kg>request.capacity_kg: continue
            leg=distance(lat,lon,stop.latitude,stop.longitude); arrival=now+timedelta(hours=leg/request.average_speed_kmh)
            if stop.window_end and arrival>stop.window_end: continue
            candidates.append((max(arrival,stop.window_start) if stop.window_start else arrival,leg,stop.id,stop))
        if not candidates: break
        arrival,leg,_,stop=min(candidates,key=lambda x:(x[0],x[1],x[2])); arrival=max(arrival,stop.window_start) if stop.window_start else arrival
        total+=leg; now=arrival+timedelta(minutes=stop.service_minutes); load+=stop.weight_kg; lat=stop.latitude;lon=stop.longitude
        route.append({"stop_id":stop.id,"arrival":arrival.isoformat(),"leg_km":round(leg,2),"load_kg":round(load,2)})
        remaining.remove(stop)
    infeasible=[{"stop_id":s.id,"reason":"capacity" if load+s.weight_kg>request.capacity_kg else "delivery_window_or_unreachable"} for s in remaining]
    elapsed=(now-request.start_at).total_seconds()/60
    return {"route":route,"infeasible":infeasible,"distance_km":round(total,2),"estimated_minutes":round(elapsed),"compute_ms":round((perf_counter()-started)*1000,3),"method":"deterministic feasibility-aware greedy; haversine x 1.25","limitations":["Approximate distance; not road routing or traffic aware","Greedy sequence is not globally optimal","Does not solve globally optimal multi-vehicle routing"]}
