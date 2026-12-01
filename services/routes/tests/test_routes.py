from fastapi.testclient import TestClient
from app.main import app
client=TestClient(app)
auth={'Authorization':'Bearer local_service_token_change_me'}
def test_route_capacity_and_sequence():
    r=client.post('/v1/optimize',json={'origin_lat':0,'origin_lon':0,'capacity_kg':5,'average_speed_kmh':40,'start_at':'2026-12-01T08:00:00Z','stops':[{'id':'a','latitude':0.01,'longitude':0,'weight_kg':3},{'id':'b','latitude':0.02,'longitude':0,'weight_kg':3}]},headers=auth)
    assert r.status_code==200 and len(r.json()['route'])==1 and r.json()['infeasible'][0]['reason']=='capacity'
    assert r.json()['estimated_minutes'] >= 0 and r.json()['compute_ms'] >= 0
def test_reject_invalid_coordinates():
    r=client.post('/v1/optimize',json={'origin_lat':91,'origin_lon':0,'capacity_kg':5,'stops':[]},headers=auth)
    assert r.status_code==422
def test_empty_route():
    r=client.post('/v1/optimize',json={'origin_lat':0,'origin_lon':0,'capacity_kg':10,'stops':[]},headers=auth)
    assert r.status_code==200 and not r.json()['route']
def test_rejects_invalid_delivery_window():
    r=client.post('/v1/optimize',json={'origin_lat':0,'origin_lon':0,'capacity_kg':10,'start_at':'2026-12-01T08:00:00Z','stops':[{'id':'a','latitude':0,'longitude':0,'weight_kg':1,'window_start':'2026-12-01T10:00:00Z','window_end':'2026-12-01T09:00:00Z'}]},headers=auth)
    assert r.status_code==422
def test_infeasible_window_is_reported():
    r=client.post('/v1/optimize',json={'origin_lat':0,'origin_lon':0,'capacity_kg':10,'average_speed_kmh':30,'start_at':'2026-12-01T08:00:00Z','stops':[{'id':'late','latitude':5,'longitude':5,'weight_kg':1,'window_end':'2026-12-01T08:01:00Z'}]},headers=auth)
    assert r.status_code==200 and r.json()['infeasible'][0]['stop_id']=='late'
def test_service_auth_required():
    r=client.post('/v1/optimize',json={'origin_lat':0,'origin_lon':0,'capacity_kg':10,'stops':[]})
    assert r.status_code==401


def test_cloud_start_rejects_missing_or_default_service_token():
    import os, subprocess, sys
    base = {k: v for k, v in os.environ.items() if k != "INTERNAL_SERVICE_TOKEN"}
    for token in (None, "local_service_token_change_me", "short"):
        env = dict(base, VERCEL="1", **({"INTERNAL_SERVICE_TOKEN": token} if token else {}))
        result = subprocess.run([sys.executable, "-c", "import app.main"], env=env, capture_output=True, text=True)
        assert result.returncode != 0 and "INTERNAL_SERVICE_TOKEN" in result.stderr
    ok = dict(base, VERCEL="1", INTERNAL_SERVICE_TOKEN="x" * 40)
    assert subprocess.run([sys.executable, "-c", "import app.main"], env=ok).returncode == 0


def test_timezone_naive_delivery_window_is_rejected_not_500():
    from fastapi.testclient import TestClient
    from app.main import app, SERVICE_TOKEN
    body = {"origin_lat": 12.97, "origin_lon": 77.59, "capacity_kg": 100, "start_at": "2026-12-01T10:00:00+00:00",
            "stops": [{"id": "s1", "latitude": 12.98, "longitude": 77.6, "weight_kg": 5, "window_start": "2026-12-01T10:00:00", "window_end": "2026-12-01T12:00:00"}]}
    response = TestClient(app).post("/v1/optimize", json=body, headers={"authorization": f"Bearer {SERVICE_TOKEN}"})
    assert response.status_code == 422
