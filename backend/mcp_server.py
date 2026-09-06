# backend/mcp_server.py
from mcp.server.fastmcp import FastMCP
import clickhouse_connect
import os
from dotenv import load_dotenv

load_dotenv()

# Initialize our custom FastMCP server
mcp = FastMCP("CUTBACK_Telemetry")

def get_client():
    return clickhouse_connect.get_client(
        host=os.getenv("CLICKHOUSE_HOST"),
        port=int(os.getenv("CLICKHOUSE_PORT", 8443)),
        username=os.getenv("CLICKHOUSE_USER"),
        password=os.getenv("CLICKHOUSE_PASSWORD"),
        secure=True
    )

@mcp.tool()
def get_scene_retention(episode_id: str) -> str:
    """ALWAYS USE THIS FIRST. Get the average watch duration and unique viewers for every scene in an episode to find anomalies."""
    client = get_client()
    result = client.query(
        "SELECT scene_id, count(DISTINCT viewer_id) as viewers, AVG(watch_duration) as avg_duration "
        "FROM viewing_events WHERE episode_id = {ep:String} GROUP BY scene_id ORDER BY scene_id",
        parameters={"ep": episode_id}
    )
    return str([{"scene": r[0], "viewers": r[1], "avg_duration": round(r[2], 2)} for r in result.result_rows])

@mcp.tool()
def get_device_breakdown(scene_id: str) -> str:
    """Use this ONLY IF you find an anomaly. Get the average watch duration broken down by device type (TV vs Mobile) for a specific scene."""
    client = get_client()
    result = client.query(
        "SELECT device, AVG(watch_duration) as avg_duration FROM viewing_events "
        "WHERE scene_id = {sc:String} GROUP BY device",
        parameters={"sc": scene_id}
    )
    return str([{"device": r[0], "avg_duration": round(r[1], 2)} for r in result.result_rows])

if __name__ == "__main__":
    mcp.run_stdio()