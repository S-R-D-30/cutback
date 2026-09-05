# backend/agent.py
import asyncio
import os
import shutil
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

async def run_investigation(query_text: str) -> str:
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
            "Your job is to investigate audience drop-offs and streaming performance using the available ClickHouse MCP tools. "
            "Query the database using the tools to inspect viewing events, episodes, scenes, and retention anomalies. "
            "When you find data, identify anomalies (like drop-offs in specific scenes) and provide an evidence-backed editorial recommendation."
        ),
        tools=[mcp_toolset]
    )

    app_name = "cutback_app"
    user_id = "producer_shivam"
    session_id = "investigation_session_01"

    session_service = InMemorySessionService()
    await session_service.create_session(
        app_name=app_name,
        user_id=user_id,
        session_id=session_id
    )

    runner = Runner(
        agent=cutback_agent,
        app_name=app_name,
        session_service=session_service
    )

    content = types.Content(role="user", parts=[types.Part(text=query_text)])
    final_response = "Agent did not produce a final response."
    
    async for event in runner.run_async(
        user_id=user_id,
        session_id=session_id,
        new_message=content
    ):
        if event.is_final_response() and event.content and event.content.parts:
            final_response = "".join(p.text for p in event.content.parts if p.text)

    return final_response

# (Optional) Keep a quick test block for running via terminal
if __name__ == "__main__":
    test_query = "Investigate why Episode E06 is underperforming. Please analyze scene retention in viewing_events to find the cause."
    report = asyncio.run(run_investigation(test_query))
    print("\n=== CUTBACK INVESTIGATION REPORT (VIA MCP) ===")
    print(report)
    print("================================================")