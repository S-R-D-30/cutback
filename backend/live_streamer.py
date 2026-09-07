# backend/live_streamer.py
import time
import uuid
import random
from datetime import datetime
import clickhouse_connect
import os
from dotenv import load_dotenv

load_dotenv()

def run_live_stream():
    print("🚀 Starting LIVE telemetry broadcast for Episode 08...")
    client = clickhouse_connect.get_client(
        host=os.getenv("CLICKHOUSE_HOST"),
        port=int(os.getenv("CLICKHOUSE_PORT", 8443)),
        username=os.getenv("CLICKHOUSE_USER"),
        password=os.getenv("CLICKHOUSE_PASSWORD"),
        secure=True
    )

    # 1. Announce the new episode to the database
    client.command("ALTER TABLE episodes DELETE WHERE episode_id = 'E08'")
    client.command("ALTER TABLE scenes DELETE WHERE episode_id = 'E08'")
    client.command("ALTER TABLE viewing_events DELETE WHERE episode_id = 'E08'")
    time.sleep(2) # Wait for ClickHouse mutations

    client.insert('episodes', [['E08', 'SHOW1', 8, 3600, datetime.now()]], column_names=['episode_id', 'show_id', 'episode_number', 'duration', 'release_date'])
    scenes_data = [[f"E08_S{i:02d}", 'E08', i, (i-1)*360, i*360] for i in range(1, 11)]
    client.insert('scenes', scenes_data, column_names=['scene_id', 'episode_id', 'scene_number', 'start_time', 'end_time'])

    scene_index = 1
    viewers_injected = 0

    print("📺 Broadcast live. Injecting viewers...")
    while scene_index <= 10:
        events = []
        # Inject 100 viewers per scene batch
        for i in range(100):
            device = random.choice(['Mobile', 'TV'])
            
            # THE LIVE ANOMALY: At Scene 4, TVs suddenly crash
            if scene_index >= 4 and device == 'TV':
                watch_time = random.randint(10, 40)
            else:
                watch_time = random.randint(340, 360)
                
            events.append([uuid.uuid4(), f"LIVE_{viewers_injected}", 'E08', f"E08_S{scene_index:02d}", datetime.now(), watch_time, device, 'New'])
            viewers_injected += 1
            
        client.insert('viewing_events', events, column_names=['event_id', 'viewer_id', 'episode_id', 'scene_id', 'timestamp', 'watch_duration', 'device', 'viewer_type'])
        
        print(f"✅ Scene {scene_index:02d} broadcasted. {viewers_injected} total viewer events recorded.")
        scene_index += 1
        time.sleep(5) # Wait 5 seconds before the next scene hits

    print("🏁 Episode 08 broadcast complete.")

if __name__ == "__main__":
    run_live_stream()