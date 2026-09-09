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

# Runtime fallback values only. The source of truth is ClickHouse.
DEFAULT_SYSTEM_CONFIG = {
    "retentionDropSensitivity": 35,
    "minimumCohortSize": 50
}

app = FastAPI(title="CUTBACK Agent API")


def get_clickhouse_client():
    return clickhouse_connect.get_client(
        host=os.getenv("CLICKHOUSE_HOST"),
        port=int(os.getenv("CLICKHOUSE_PORT", 8443)),
        username=os.getenv("CLICKHOUSE_USER"),
        password=os.getenv("CLICKHOUSE_PASSWORD"),
        secure=True
    )


def load_system_config(client):
    result = client.query(
        "SELECT retentionDropSensitivity, minimumCohortSize "
        "FROM cutback_system_config "
        "WHERE config_id = 1 "
        "ORDER BY updated_at DESC "
        "LIMIT 1"
    )
    if not result.result_rows:
        return DEFAULT_SYSTEM_CONFIG.copy()

    row = result.result_rows[0]
    return {
        "retentionDropSensitivity": int(row[0]),
        "minimumCohortSize": int(row[1])
    }


def load_intervention_registry(client):
    result = client.query(
        "SELECT id, argMax(name, updated_at) AS name, "
        "argMax(weight, updated_at) AS weight "
        "FROM cutback_intervention_registry "
        "GROUP BY id "
        "ORDER BY id"
    )
    return [
        {"id": row[0], "name": row[1], "weight": int(row[2])}
        for row in result.result_rows
    ]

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
                
                # 2. Load persisted thresholds on every polling cycle so configuration
                # changes are picked up without restarting the server.
                system_config = load_system_config(client)
                config_signature = (
                    system_config["retentionDropSensitivity"],
                    system_config["minimumCohortSize"]
                )

                # Only run heavy analytics if telemetry or configuration changed.
                if current_count != last_count or config_signature != getattr(event_generator, "_last_config_signature", None):
                    episodes_count = client.query("SELECT count(DISTINCT episode_id) FROM viewing_events").result_rows[0][0]
                    scenes_count = client.query("SELECT count(DISTINCT scene_id) FROM viewing_events").result_rows[0][0]
                    
                    retention_data = client.query(
                        "SELECT episode_id, scene_id, AVG(watch_duration) as avg_duration, "
                        "uniqExact(viewer_id) as cohort_size "
                        "FROM viewing_events "
                        "GROUP BY episode_id, scene_id ORDER BY episode_id, scene_id"
                    ).result_rows
                    
                    alerts = []
                    healthy_episodes = set(client.query("SELECT DISTINCT episode_id FROM viewing_events").result_rows[x][0] for x in range(episodes_count))
                    
                    previous_ep = None
                    previous_duration = None
                    previous_cohort_size = None

                    for row in retention_data:
                        ep, scene, duration, cohort_size = row[0], row[1], row[2], int(row[3])

                        if ep == previous_ep and previous_duration is not None:
                            previous_scene_cohort = previous_cohort_size or 0

                            # A sequential drop is significant only when both adjacent
                            # scene cohorts meet the persisted minimum cohort size.
                            if (
                                previous_duration > 0
                                and cohort_size >= system_config["minimumCohortSize"]
                                and previous_scene_cohort >= system_config["minimumCohortSize"]
                            ):
                                drop_percentage = ((previous_duration - duration) / previous_duration) * 100

                                if drop_percentage > system_config["retentionDropSensitivity"]:
                                    alerts.append({
                                        "episode": ep,
                                        "scene": scene,
                                        "severity": "CRITICAL" if drop_percentage > 70 else "HIGH",
                                        "message": (
                                            f"Audience retention collapse detected (-{round(drop_percentage)}%). "
                                            f"Cohort size: {cohort_size}."
                                        ),
                                        "drop": round(drop_percentage)
                                    })
                                    if ep in healthy_episodes:
                                        healthy_episodes.remove(ep)

                        previous_ep = ep
                        previous_duration = duration
                        previous_cohort_size = cohort_size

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
                    event_generator._last_config_signature = config_signature
                    event_generator._last_config_signature = config_signature
                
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


class InterventionItem(BaseModel):
    id: str
    name: str
    weight: int


@app.get("/api/config")
def get_configuration():
    try:
        client = get_clickhouse_client()
        thresholds = load_system_config(client)
        return {
            "dataSource": "ClickHouse Cloud Analytics",
            "host": os.getenv("CLICKHOUSE_HOST", "cutback-demo.clickhouse.cloud"),
            "status": "Live",
            "thresholds": thresholds
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to load configuration: {e}")


@app.post("/api/config")
def update_configuration(new_config: ConfigUpdate):
    if new_config.retentionDropSensitivity < 0 or new_config.minimumCohortSize < 1:
        raise HTTPException(
            status_code=400,
            detail="Retention sensitivity must be >= 0 and minimum cohort size must be >= 1."
        )

    try:
        client = get_clickhouse_client()

        # Persist the singleton configuration row in ClickHouse.
        client.command(
            "ALTER TABLE cutback_system_config DELETE WHERE config_id = 1",
            settings={"mutations_sync": 1}
        )
        client.insert(
            "cutback_system_config",
            [[1, new_config.retentionDropSensitivity, new_config.minimumCohortSize]],
            column_names=["config_id", "retentionDropSensitivity", "minimumCohortSize"]
        )

        persisted = load_system_config(client)
        return {
            "status": "success",
            "message": "Configuration persisted to ClickHouse successfully.",
            "thresholds": persisted
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to persist configuration: {e}")


@app.get("/api/interventions")
def get_interventions():
    try:
        client = get_clickhouse_client()
        return {"interventions": load_intervention_registry(client)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to load intervention registry: {e}")


@app.post("/api/interventions")
def add_intervention(intervention: InterventionItem):
    if not intervention.id.strip() or not intervention.name.strip():
        raise HTTPException(status_code=400, detail="Intervention id and name are required.")
    if intervention.weight < 0:
        raise HTTPException(status_code=400, detail="Intervention weight must be >= 0.")

    try:
        client = get_clickhouse_client()
        existing = client.query(
            "SELECT id FROM cutback_intervention_registry WHERE id = {id:String} LIMIT 1",
            parameters={"id": intervention.id}
        ).result_rows

        if existing:
            raise HTTPException(status_code=409, detail="An intervention with this id already exists.")

        client.insert(
            "cutback_intervention_registry",
            [[intervention.id, intervention.name.strip(), intervention.weight]],
            column_names=["id", "name", "weight"]
        )

        return {
            "status": "success",
            "message": "Intervention persisted to ClickHouse successfully.",
            "interventions": load_intervention_registry(client)
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to persist intervention: {e}")


@app.delete("/api/interventions/{intervention_id}")
def remove_intervention(intervention_id: str):
    try:
        client = get_clickhouse_client()
        client.command(
            "ALTER TABLE cutback_intervention_registry DELETE WHERE id = {id:String}",
            parameters={"id": intervention_id},
            settings={"mutations_sync": 1}
        )

        return {
            "status": "success",
            "message": "Intervention removed from ClickHouse successfully.",
            "interventions": load_intervention_registry(client)
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to remove intervention: {e}")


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