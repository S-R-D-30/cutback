# backend/main.py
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

# UPDATE: We now expect an episode_id instead of a raw query string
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