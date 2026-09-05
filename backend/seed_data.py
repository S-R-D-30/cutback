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

    print("Clearing old data...")
    client.command("TRUNCATE TABLE IF EXISTS viewing_events")
    client.command("TRUNCATE TABLE IF EXISTS episodes")
    client.command("TRUNCATE TABLE IF EXISTS scenes")

    print("Inserting Episode and Scene data...")
    episodes_data = [
        ['E05', 'SHOW1', 5, 3600, datetime(2026, 8, 1)],
        ['E06', 'SHOW1', 6, 3600, datetime(2026, 8, 8)]
    ]
    client.insert('episodes', episodes_data, column_names=['episode_id', 'show_id', 'episode_number', 'duration', 'release_date'])

    scenes_data = []
    for ep in ['E05', 'E06']:
        for i in range(1, 11):
            scene_id = f"{ep}_S{i:02d}"
            scenes_data.append([scene_id, ep, i, (i-1)*360, i*360])
    client.insert('scenes', scenes_data, column_names=['scene_id', 'episode_id', 'scene_number', 'start_time', 'end_time'])

    print("Injecting Viewer Telemetry (Building the perfect demo dataset)...")
    events_data = []
    base_time = datetime(2026, 8, 10)

    # 1. Healthy viewing for scenes 1 through 6 (100 viewers watch normally)
    for scene_num in range(1, 7):
        scene_id = f"E06_S{scene_num:02d}"
        for i in range(100):
            device = 'Mobile' if i % 2 == 0 else 'TV'
            viewer_type = 'New' if i % 3 == 0 else 'Returning'
            # Everyone watches normally (around 350 seconds for a 360s scene)
            watch_time = random.randint(340, 360) 
            events_data.append([uuid.uuid4(), f"V_{i}", 'E06', scene_id, base_time, watch_time, device, viewer_type])

    # 2. THE ANOMALY: Scene 7 hits, and Mobile/New viewers instantly drop off
    for i in range(100):
        device = 'Mobile' if i % 2 == 0 else 'TV'
        viewer_type = 'New' if i % 3 == 0 else 'Returning'
        
        if device == 'Mobile' or viewer_type == 'New':
            watch_time = random.randint(30, 60)  # Massive drop-off!
        else:
            watch_time = random.randint(340, 360) # Returning TV viewers stay
            
        events_data.append([uuid.uuid4(), f"V_{i}", 'E06', 'E06_S07', base_time + timedelta(minutes=40), watch_time, device, viewer_type])

    client.insert('viewing_events', events_data, column_names=['event_id', 'viewer_id', 'episode_id', 'scene_id', 'timestamp', 'watch_duration', 'device', 'viewer_type'])

    print("Database perfectly seeded for demo! E06 has healthy retention up to Scene 7, where the anomaly hits.")

if __name__ == "__main__":
    seed_database()