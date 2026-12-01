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
