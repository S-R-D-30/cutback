# backend/seed_data.py
import clickhouse_connect
import os
import uuid
import random
from datetime import datetime, timedelta
from dotenv import load_dotenv

load_dotenv()

def seed_database():
    print("Connecting to ClickHouse...")
    client = clickhouse_connect.get_client(
        host=os.getenv("CLICKHOUSE_HOST"),
        port=int(os.getenv("CLICKHOUSE_PORT", 8443)),
        username=os.getenv("CLICKHOUSE_USER"),
        password=os.getenv("CLICKHOUSE_PASSWORD"),
        secure=True
    )

    client.command("TRUNCATE TABLE IF EXISTS viewing_events")
    client.command("TRUNCATE TABLE IF EXISTS episodes")
    client.command("TRUNCATE TABLE IF EXISTS scenes")

    print("Inserting Episode and Scene data...")
    episodes_data = [
        ['E05', 'SHOW1', 5, 3600, datetime(2026, 8, 1)],
        ['E06', 'SHOW1', 6, 3600, datetime(2026, 8, 8)],
        ['E07', 'SHOW1', 7, 3600, datetime(2026, 8, 15)]
    ]
    client.insert('episodes', episodes_data, column_names=['episode_id', 'show_id', 'episode_number', 'duration', 'release_date'])

    scenes_data = []
    for ep in ['E05', 'E06', 'E07']:
        for i in range(1, 11):
            scenes_data.append([f"{ep}_S{i:02d}", ep, i, (i-1)*360, i*360])
    client.insert('scenes', scenes_data, column_names=['scene_id', 'episode_id', 'scene_number', 'start_time', 'end_time'])

    print("Injecting Viewer Telemetry...")
    events_data = []
    base_time = datetime(2026, 8, 20)

    # Helper function to generate viewers
    def generate_viewers(ep, end_scene, drop_scene=None, drop_type=None):
        for scene_num in range(1, end_scene + 1):
            scene_id = f"{ep}_S{scene_num:02d}"
            for i in range(100):
                device = 'Mobile' if i % 2 == 0 else 'TV'
                viewer_type = 'New' if i % 3 == 0 else 'Returning'
                
                watch_time = random.randint(340, 360)
                
                if drop_scene and scene_num >= drop_scene:
                    if drop_type == 'ALL' or (drop_type == 'MOBILE' and device == 'Mobile'):
                        watch_time = random.randint(20, 60)
                
                events_data.append([uuid.uuid4(), f"V_{i}", ep, scene_id, base_time, watch_time, device, viewer_type])

    # E05: Healthy control (All 10 scenes perfect)
    generate_viewers('E05', 10)
    
    # E06: Content Anomaly (Universal drop-off at S07)
    generate_viewers('E06', 10, drop_scene=7, drop_type='ALL')
    
    # E07: Device Anomaly (Mobile users crash at S03, TV users are fine)
    generate_viewers('E07', 10, drop_scene=3, drop_type='MOBILE')

    client.insert('viewing_events', events_data, column_names=['event_id', 'viewer_id', 'episode_id', 'scene_id', 'timestamp', 'watch_duration', 'device', 'viewer_type'])
    print("Database seeded with Multi-Dimensional Anomalies!")

if __name__ == "__main__":
    seed_database()