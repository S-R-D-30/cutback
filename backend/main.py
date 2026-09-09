# backend/main.py
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from agent import run_investigation
import clickhouse_connect
import os
import asyncio
import json
from fastapi.responses import StreamingResponse
from agent import run_investigation, run_chat_query
import uuid
import random
from datetime import datetime
from agent import run_investigation, run_chat_query, run_intervention_analysis
from typing import List, Dict, Any

# Global System Configuration
SYSTEM_CONFIG = {
    "retentionDropSensitivity": 35,
    "minimumCohortSize": 50
}

app = FastAPI(title="CUTBACK Agent API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class InvestigateRequest(BaseModel):
    episode_id: str

@app.post("/api/investigate")
async def investigate(request: InvestigateRequest):
    try:
        # 1. Run the AI Agent
        report = await run_investigation(request.episode_id)

        # 2. Fetch chart data for the specific episode
        client = clickhouse_connect.get_client(
            host=os.getenv("CLICKHOUSE_HOST"),
            port=int(os.getenv("CLICKHOUSE_PORT", 8443)),
            username=os.getenv("CLICKHOUSE_USER"),
            password=os.getenv("CLICKHOUSE_PASSWORD"),
            secure=True
        )

        result = client.query(
            "SELECT scene_id, AVG(watch_duration) as avg_duration FROM viewing_events WHERE episode_id = {ep:String} GROUP BY scene_id ORDER BY scene_id",
            parameters={"ep": request.episode_id}
        )

        chart_data = [{"scene": row[0].split('_')[1], "retention": round(row[1], 2)} for row in result.result_rows]

        # 3. NEW: Deterministically find the worst performing scene to draw a diagnostic mini-chart
        if result.result_rows:
            worst_scene_row = min(result.result_rows, key=lambda x: x[1])
            worst_scene_id = worst_scene_row[0]
            
            device_result = client.query(
                "SELECT device, AVG(watch_duration) as avg_duration FROM viewing_events WHERE episode_id = {ep:String} AND scene_id = {scene:String} GROUP BY device",
                parameters={"ep": request.episode_id, "scene": worst_scene_id}
            )
            device_data = [{"device": row[0], "duration": round(row[1], 2)} for row in device_result.result_rows]
            worst_scene_short = worst_scene_id.split('_')[1]
        else:
            device_data = []
            worst_scene_short = ""

        return {
            "report": report,
            "chartData": chart_data,
            "deviceData": device_data,
            "worstScene": worst_scene_short
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/episodes")
def get_episodes():
    try:
        client = clickhouse_connect.get_client(
            host=os.getenv("CLICKHOUSE_HOST"),
            port=int(os.getenv("CLICKHOUSE_PORT", 8443)),
            username=os.getenv("CLICKHOUSE_USER"),
            password=os.getenv("CLICKHOUSE_PASSWORD"),
            secure=True
        )

        # Dynamically fetch unique episodes from the database
        result = client.query("SELECT DISTINCT episode_id FROM episodes ORDER BY episode_id")
        episodes = [row[0] for row in result.result_rows]

        return {"episodes": episodes}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/overview/stream")
async def stream_system_overview():
    async def event_generator():
        last_count = -1
        
        # Open a single client connection for the stream
        client = clickhouse_connect.get_client(
            host=os.getenv("CLICKHOUSE_HOST"),
            port=int(os.getenv("CLICKHOUSE_PORT", 8443)),
            username=os.getenv("CLICKHOUSE_USER"),
            password=os.getenv("CLICKHOUSE_PASSWORD"),
            secure=True
        )

        while True:
            try:
                # 1. THE LIGHTWEIGHT TRIGGER: Only takes 1 millisecond
                current_count = client.query("SELECT count() FROM viewing_events").result_rows[0][0]
                
                # 2. Only run the heavy analytics if new data arrived!
                if current_count != last_count:
                    episodes_count = client.query("SELECT count(DISTINCT episode_id) FROM viewing_events").result_rows[0][0]
                    scenes_count = client.query("SELECT count(DISTINCT scene_id) FROM viewing_events").result_rows[0][0]
                    
                    retention_data = client.query(
                        "SELECT episode_id, scene_id, AVG(watch_duration) as avg_duration "
                        "FROM viewing_events GROUP BY episode_id, scene_id ORDER BY episode_id, scene_id"
                    ).result_rows
                    
                    alerts = []
                    healthy_episodes = set(client.query("SELECT DISTINCT episode_id FROM viewing_events").result_rows[x][0] for x in range(episodes_count))
                    
                    previous_ep = None
                    previous_duration = None
                    
                    for row in retention_data:
                        ep, scene, duration = row[0], row[1], row[2]
                        if ep == previous_ep and previous_duration is not None:
                            drop_percentage = ((previous_duration - duration) / previous_duration) * 100
                            
                            # Dynamically check against the user's configured sensitivity threshold
                            if drop_percentage > SYSTEM_CONFIG["retentionDropSensitivity"]:
                                alerts.append({
                                    "episode": ep,
                                    "scene": scene,
                                    "severity": "CRITICAL" if drop_percentage > 70 else "HIGH",
                                    "message": f"Audience retention collapse detected (-{round(drop_percentage)}%).",
                                    "drop": round(drop_percentage)
                                })
                                if ep in healthy_episodes:
                                    healthy_episodes.remove(ep)
                        
                        previous_ep = ep
                        previous_duration = duration

                    # Construct the payload
                    payload = {
                        "episodesScanned": episodes_count,
                        "scenesAnalyzed": scenes_count,
                        "criticalAnomalies": len([a for a in alerts if a['severity'] == 'CRITICAL']),
                        "highAnomalies": len([a for a in alerts if a['severity'] == 'HIGH']),
                        "healthyContent": len(healthy_episodes),
                        "healthyEpisodes": sorted(list(healthy_episodes)), # <-- ADDED THIS
                        "alerts": alerts
                    }
                    
                    # Yield the data to the React client instantly
                    yield f"data: {json.dumps(payload)}\n\n"
                    
                    last_count = current_count # Update our trigger
                
                # Wait 2 seconds before checking the trigger again
                await asyncio.sleep(2)
                
            except asyncio.CancelledError:
                break # Clean disconnect if the user closes the dashboard
            except Exception as e:
                print(f"Streaming error: {e}")
                await asyncio.sleep(5)

    return StreamingResponse(event_generator(), media_type="text/event-stream")

class ConfigUpdate(BaseModel):
    retentionDropSensitivity: int
    minimumCohortSize: int

@app.get("/api/config")
def get_configuration():
    return {
        "dataSource": "ClickHouse Cloud Analytics",
        "host": os.getenv("CLICKHOUSE_HOST", "cutback-demo.clickhouse.cloud"),
        "status": "Live",
        "thresholds": SYSTEM_CONFIG
    }

@app.post("/api/config")
def update_configuration(new_config: ConfigUpdate):
    SYSTEM_CONFIG["retentionDropSensitivity"] = new_config.retentionDropSensitivity
    SYSTEM_CONFIG["minimumCohortSize"] = new_config.minimumCohortSize
    return {"status": "success", "message": "Configuration updated successfully."}

class ChatRequest(BaseModel):
    query: str

@app.post("/api/chat")
async def chat_endpoint(request: ChatRequest):
    try:
        response = await run_chat_query(request.query)
        return {"reply": response}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class InterventionItem(BaseModel):
    id: str
    name: str
    weight: int

class DeployFixRequest(BaseModel):
    episode_id: str
    interventions: List[InterventionItem] = []

@app.post("/api/deploy-fix")
async def deploy_fix(request: DeployFixRequest):
    try:
        client = clickhouse_connect.get_client(
            host=os.getenv("CLICKHOUSE_HOST"),
            port=int(os.getenv("CLICKHOUSE_PORT", 8443)),
            username=os.getenv("CLICKHOUSE_USER"),
            password=os.getenv("CLICKHOUSE_PASSWORD"),
            secure=True
        )

        # 1. Clean previous Post-Fix cohort for this episode
        client.command(
            f"ALTER TABLE viewing_events DELETE WHERE viewer_type = 'Post-Fix' AND episode_id = '{request.episode_id}'",
            settings={'mutations_sync': 1}
        )

        # 2. DYNAMIC THRESHOLD CALCULATION
        # Autonomously discover the "Healthy Baseline" (Max) and "Anomaly Floor" (Min) for this specific episode
        stats_query = f"""
            SELECT MAX(avg_dur), MIN(avg_dur) FROM (
                SELECT scene_id, AVG(watch_duration) as avg_dur 
                FROM viewing_events 
                WHERE episode_id = '{request.episode_id}' AND viewer_type = 'New' 
                GROUP BY scene_id
            )
        """
        stats_result = client.query(stats_query).result_rows[0]
        
        baseline_healthy = float(stats_result[0]) if stats_result[0] else 350.0
        baseline_broken = float(stats_result[1]) if stats_result[1] else 35.0

        # Define dynamic percentage thresholds (90% for success, 30% for partial)
        success_threshold = baseline_healthy * 0.90
        partial_threshold = baseline_healthy * 0.30

        # 3. MATHEMATICAL SIMULATION
        total_added_weight = sum(item.weight for item in request.interventions)
        
        # Add custom weights to the actual dynamic anomaly floor
        simulated_duration = min(baseline_healthy, baseline_broken + total_added_weight)

        # Autonomously determine outcome based on dynamic thresholds
        if simulated_duration >= success_threshold:
            outcome_type = "SUCCESS"
        elif simulated_duration >= partial_threshold:
            outcome_type = "PARTIAL"
        else:
            outcome_type = "FAILURE"

        # 4. Generate the 1,000 synthetic viewers
        events = []
        for i in range(1, 11):
            scene_id = f"{request.episode_id}_S{i:02d}"
            for _ in range(100):
                # Apply healthy baseline to early scenes, simulated duration to broken scenes (S07+)
                if i < 7:
                    duration = baseline_healthy + random.randint(-5, 5)
                else:
                    duration = simulated_duration + random.randint(-5, 5)

                duration = max(0, min(baseline_healthy, duration)) # Ensure realistic boundaries

                events.append([
                    uuid.uuid4(),
                    f"POSTFIX_{uuid.uuid4().hex[:8]}",
                    request.episode_id,
                    scene_id,
                    datetime.now(),
                    duration,
                    random.choice(['Mobile', 'TV']),
                    'Post-Fix'
                ])

        client.insert(
            'viewing_events',
            events,
            column_names=['event_id', 'viewer_id', 'episode_id', 'scene_id', 'timestamp', 'watch_duration', 'device', 'viewer_type']
        )

        # 5. Pass dynamic baseline and intervention names to the agent
        applied_names = [item.name for item in request.interventions]
        
        # We now pass the dynamic baseline_healthy so the AI knows what "Success" looks like
        intervention_report = await run_intervention_analysis(request.episode_id, applied_names, baseline_healthy)

        return {"status": "success", "interventionReport": intervention_report, "outcome": outcome_type}
    except Exception as e:
        print(f"Deployment Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))