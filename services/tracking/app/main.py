from datetime import datetime, timedelta, timezone
from math import asin, cos, radians, sin, sqrt
from fastapi import FastAPI, HTTPException, Header
import os
from pydantic import BaseModel, Field, field_validator
from typing import Optional

app = FastAPI(title="RouteSphere Tracking", version="0.1.0")
def _require_service_token(value):
    """Refuse to start on Vercel without a strong, non-default internal service token."""
    if os.getenv("VERCEL") == "1" and (not value or len(value) < 32 or "change_me" in value or "local_only" in value):
        raise RuntimeError("Required cloud configuration missing or unsafe: INTERNAL_SERVICE_TOKEN")
    return value

SERVICE_TOKEN = _require_service_token(os.getenv("INTERNAL_SERVICE_TOKEN", "local_service_token_change_me"))
class PositionEvent(BaseModel):
    shipment_id: str = Field(min_length=1, max_length=100)
    device_id: str = Field(min_length=1, max_length=100)
    event_id: str = Field(min_length=1, max_length=100)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    occurred_at: datetime
    @field_validator("occurred_at")
    @classmethod
    def reject_far_future(cls, value: datetime):
        if value.tzinfo is None:
            raise ValueError("occurred_at must include timezone")
        if value > datetime.now(timezone.utc) + timedelta(minutes=5):
            raise ValueError("occurred_at is outside accepted clock skew")
        return value

class EtaRequest(BaseModel):
    origin_lat: float = Field(ge=-90, le=90)
    origin_lon: float = Field(ge=-180, le=180)
    destination_lat: float = Field(ge=-90, le=90)
    destination_lon: float = Field(ge=-180, le=180)
    average_speed_kmh: float = Field(gt=0, le=150)

@app.get("/health/live")
def live(): return {"status":"ok"}
@app.get("/health/ready")
def ready(): return {"status":"ready","mode":"stateless-compute; authoritative events live in PostgreSQL"}
@app.post("/v1/eta")
def eta(request: EtaRequest, authorization: Optional[str]=Header(default=None)):
    if authorization != f"Bearer {SERVICE_TOKEN}": raise HTTPException(status_code=401,detail="Service authentication required")
    origin_lat = request.origin_lat
    origin_lon = request.origin_lon
    destination_lat = request.destination_lat
    destination_lon = request.destination_lon
    average_speed_kmh = request.average_speed_kmh
    radius=6371.0088
    dlat=radians(destination_lat-origin_lat); dlon=radians(destination_lon-origin_lon)
    a=sin(dlat/2)**2+cos(radians(origin_lat))*cos(radians(destination_lat))*sin(dlon/2)**2
    distance=2*radius*asin(sqrt(a))*1.25
    minutes=distance/average_speed_kmh*60
    return {"distance_km":round(distance,2),"estimated_minutes":round(minutes),"estimated_arrival":datetime.now(timezone.utc).timestamp()+minutes*60,"method":"haversine_with_25_percent_road_factor","limitation":"Approximation; no road network or live traffic"}
@app.post("/v1/events/validate")
def validate_event(event: PositionEvent, authorization: Optional[str]=Header(default=None)):
    if authorization != f"Bearer {SERVICE_TOKEN}": raise HTTPException(status_code=401,detail="Service authentication required")
    return {"valid":True,"event":event.model_dump(mode="json"),"projection_policy":"Persist append-only; advance latest position only when (occurred_at,event_id) is newer"}
@app.get("/v1/summary")
def summary(authorization: Optional[str]=Header(default=None)):
    if authorization != f"Bearer {SERVICE_TOKEN}": raise HTTPException(status_code=401,detail="Service authentication required")
    return {"mode":"database-backed aggregation is completed through Node API phase","positions":[]}
