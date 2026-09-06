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

async def run_investigation(episode_id: str) -> str:
    query_text = f"Investigate Episode {episode_id}."
    print(f"\n[AGENT START] Investigating: '{query_text}'")

    # We use the bulletproof official ClickHouse MCP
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
            "You are CUTBACK, an autonomous AI Audience Intelligence Director. "
            "Your job is to investigate audience drop-offs using ClickHouse MCP tools. "
            "CRITICAL INVESTIGATION WORKFLOW:\n"
            "1. FIRST, query the `viewing_events` table to calculate the average `watch_duration` and count of unique viewers for EVERY scene in the requested episode.\n"
            "2. SECOND, if you detect a severe drop in watch duration (e.g., drops from ~350s to <100s), you MUST write a SECOND query. Group the `watch_duration` by `device` for that specific scene to check if the drop is isolated to Mobile or TV.\n"
            "3. Formulate a hypothesis based on this multi-step data gathering.\n\n"
            "You must output your final report EXACTLY in this Markdown format:\n\n"
            "### 🛠️ INVESTIGATION EVIDENCE TRACE\n"
            "*Document the exact SQL queries/tools you executed and the raw data you found (e.g., 'Queried scene retention and found Scene 03 dropped to 39s. Queried device split and found TV at 350s vs Mobile at 39s'). This proves your work.*\n\n"
            "### 🚨 ANOMALY DETECTED\n"
            "[State the exact scene and the duration drop. If healthy, state 'No anomalies detected'.]\n\n"
            "### 🧠 ROOT CAUSE & CONFIDENCE\n"
            "**Cause:** [Mobile-specific technical issue OR Universal Content issue OR None]\n"
            "**Confidence:** [High/Medium/Low]\n\n"
            "### 🔬 ALTERNATIVE HYPOTHESES EVALUATED\n"
            "- **Content/Creative:** [Strong/Weak evidence] - [Reason based on data]\n"
            "- **Device-Specific:** [Strong/Weak evidence] - [Reason based on data]\n\n"
            "### 🎬 RECOMMENDED ACTION\n"
            "[Specific directive for the production or engineering team]"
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