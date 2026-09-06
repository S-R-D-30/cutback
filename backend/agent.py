# backend/agent.py
import asyncio
import os
from dotenv import load_dotenv
from google.adk.agents import LlmAgent
from google.adk.tools.mcp_tool.mcp_toolset import McpToolset
from google.adk.tools.mcp_tool.mcp_session_manager import StdioConnectionParams
from mcp import StdioServerParameters
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import types

load_dotenv()

os.environ["GOOGLE_GENAI_USE_VERTEXAI"] = "1"
os.environ["GOOGLE_CLOUD_PROJECT"] = os.getenv("GOOGLE_CLOUD_PROJECT", "cutback-507714")
os.environ["GOOGLE_CLOUD_LOCATION"] = os.getenv("GOOGLE_CLOUD_LOCATION", "us-central1")

# UPDATE: Now accepts an episode_id parameter
async def run_investigation(episode_id: str) -> str:
    # A neutral prompt so the AI has to genuinely analyze the data
    query_text = f"Analyze the scene retention for Episode {episode_id} in viewing_events. Identify any significant drop-offs or confirm if retention is healthy, and provide an editorial recommendation."
    print(f"\n[AGENT START] Investigating: '{query_text}'")

    mcp_cmd = os.path.abspath(r"mcp_venv\Scripts\mcp-clickhouse.exe")

    mcp_toolset = McpToolset(
        connection_params=StdioConnectionParams(
            server_params=StdioServerParameters(
                command=mcp_cmd,
                args=[],
                env={
                    "CLICKHOUSE_HOST": os.getenv("CLICKHOUSE_HOST"),
                    "CLICKHOUSE_USER": os.getenv("CLICKHOUSE_USER", "default"),
                    "CLICKHOUSE_PASSWORD": os.getenv("CLICKHOUSE_PASSWORD"),
                    "CLICKHOUSE_PORT": str(os.getenv("CLICKHOUSE_PORT", "8443")),
                },
            ),
            timeout=30,
        )
    )

    cutback_agent = LlmAgent(
        model="gemini-2.5-flash",
        name="cutback_audience_director",
        instruction=(
            "You are CUTBACK, an AI Audience Intelligence Director. "
            "Your job is to investigate audience drop-offs using ClickHouse MCP tools. "
            "CRITICAL RULES: "
            "1. You MUST query viewing_events to calculate the UNIQUE viewer count AND the AVERAGE watch_duration for EVERY scene in the requested episode. "
            "2. You MUST compare each scene's average watch_duration sequentially against the previous scene. "
            "3. If the average watch_duration drops significantly (e.g., from ~350 seconds down to <200 seconds), this is a SEVERE ANOMALY. You must flag it. "
            "4. NEVER call an episode 'healthy' or 'performing well' if any scene exhibits this sudden drop-off. "
            "Analyze the data step-by-step, state the exact drop-off numbers as evidence, and provide an editorial recommendation."
        ),
        tools=[mcp_toolset]
    )

    app_name = "cutback_app"
    user_id = "producer_shivam"
    session_id = f"investigation_session_{episode_id}"

    session_service = InMemorySessionService()
    await session_service.create_session(app_name=app_name, user_id=user_id, session_id=session_id)

    runner = Runner(agent=cutback_agent, app_name=app_name, session_service=session_service)
    content = types.Content(role="user", parts=[types.Part(text=query_text)])
    final_response = "Agent did not produce a final response."
    
    async for event in runner.run_async(user_id=user_id, session_id=session_id, new_message=content):
        if event.is_final_response() and event.content and event.content.parts:
            final_response = "".join(p.text for p in event.content.parts if p.text)

    return final_response