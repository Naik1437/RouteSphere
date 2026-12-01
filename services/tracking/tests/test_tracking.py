from fastapi.testclient import TestClient
from app.main import app
client=TestClient(app)
auth={'Authorization':'Bearer local_service_token_change_me'}
def test_live(): assert client.get('/health/live').json()['status']=='ok'
def test_eta():
    r=client.post('/v1/eta',json={'origin_lat':12.9,'origin_lon':77.5,'destination_lat':13.0,'destination_lon':77.6,'average_speed_kmh':35},headers=auth)
    assert r.status_code==200 and r.json()['distance_km']>0
def test_invalid_coordinates():
    r=client.post('/v1/eta',json={'origin_lat':100,'origin_lon':0,'destination_lat':0,'destination_lon':0,'average_speed_kmh':35},headers=auth)
    assert r.status_code==422
def test_eta_requires_validated_request_body():
    r=client.post('/v1/eta',json={'origin_lat':12.9,'origin_lon':77.5,'destination_lat':13.0,'destination_lon':77.6,'average_speed_kmh':0},headers=auth)
    assert r.status_code==422
    assert client.get('/openapi.json').status_code==200
def test_eta_requires_service_auth():
    r=client.post('/v1/eta',json={'origin_lat':12.9,'origin_lon':77.5,'destination_lat':13.0,'destination_lon':77.6,'average_speed_kmh':35})
    assert r.status_code==401
def test_gps_validator_rejects_far_future_clock_skew():
    r=client.post('/v1/events/validate',json={'shipment_id':'test','device_id':'device','event_id':'future','latitude':12,'longitude':77,'occurred_at':'2099-01-01T00:00:00Z'},headers=auth)
    assert r.status_code==422
