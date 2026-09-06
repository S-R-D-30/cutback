from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from agent import run_investigation
import clickhouse_connect
import os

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

        # Parametrized query for safety and dynamic loading
        result = client.query(
            "SELECT scene_id, AVG(watch_duration) as avg_duration FROM viewing_events WHERE episode_id = {ep:String} GROUP BY scene_id ORDER BY scene_id",
            parameters={"ep": request.episode_id}
        )

        chart_data = [{"scene": row[0].split('_')[1], "retention": round(row[1], 2)} for row in result.result_rows]

        return {
            "report": report,
            "chartData": chart_data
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


@app.get("/api/overview")
def get_system_overview():
    try:
        client = clickhouse_connect.get_client(
            host=os.getenv("CLICKHOUSE_HOST"),
            port=int(os.getenv("CLICKHOUSE_PORT", 8443)),
            username=os.getenv("CLICKHOUSE_USER"),
            password=os.getenv("CLICKHOUSE_PASSWORD"),
            secure=True
        )

        # 1. Get real counts
        episodes_count = client.query("SELECT count(DISTINCT episode_id) FROM viewing_events").result_rows[0][0]
        scenes_count = client.query("SELECT count(DISTINCT scene_id) FROM viewing_events").result_rows[0][0]

        # 2. Autonomous Catalog Scan (Find anomalies dynamically)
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

                # If retention drops by more than 35% between sequential scenes, flag it!
                if drop_percentage > 35:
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

        return {
            "episodesScanned": episodes_count,
            "scenesAnalyzed": scenes_count,
            "criticalAnomalies": len([a for a in alerts if a['severity'] == 'CRITICAL']),
            "highAnomalies": len([a for a in alerts if a['severity'] == 'HIGH']),
            "healthyContent": len(healthy_episodes),
            "alerts": alerts
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))