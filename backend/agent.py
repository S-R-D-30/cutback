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
from datetime import datetime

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
            f"You are CUTBACK's Lead Diagnostic AI. Analyze the telemetry for {episode_id} using ClickHouse MCP tools.\n"
            "CRITICAL INVESTIGATION WORKFLOW:\n"
            "1. FIRST, query the `viewing_events` table to calculate the average `watch_duration` and count of unique viewers for EVERY scene in the requested episode.\n"
            "2. SECOND, if you detect a severe drop in watch duration, you MUST write a SECOND query grouping `watch_duration` by `device` for that specific scene to check if the drop is isolated to Mobile or TV.\n"
            "3. Formulate a hypothesis based on this data.\n\n"
            "You must output your final report EXACTLY in this Markdown format:\n\n"
            "### 🛠️ INVESTIGATION EVIDENCE TRACE\n"
            "*Document the exact SQL queries/tools you executed and the raw data you found. This proves your work.*\n\n"
            "### 🚨 ANOMALY DETECTED\n"
            "[State the exact scene and the duration drop. If healthy, state 'No anomalies detected'.]\n\n"
            "### 🧠 ROOT CAUSE & CONFIDENCE\n"
            "**Cause:** [Mobile-specific technical issue OR Universal Content issue OR None]\n"
            "**Confidence:** [High/Medium/Low]\n\n"
            "### 🔮 PREDICTIVE RISK\n"
            "[Forecast the risk if left unpatched—e.g., 'If this trend holds, cohort churn will reach 90%']\n\n"
            "### 🔬 ALTERNATIVE HYPOTHESES EVALUATED\n"
            "- **Content/Creative:** [Strong/Weak evidence] - [Reason]\n"
            "- **Device-Specific:** [Strong/Weak evidence] - [Reason]\n\n"
            "### 🎬 RECOMMENDED ACTION\n"
            "[Crucially: Recommend running a simulated intervention experiment to validate a fix.]"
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

async def run_chat_query(user_query: str) -> str:
    print(f"\n[CHAT AGENT START] Query: '{user_query}'")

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

    chat_agent = LlmAgent(
        model="gemini-2.5-flash",
        name="cutback_conversational_analyst",
        instruction=(
            "You are CUTBACK, a conversational Audience Intelligence AI for a streaming studio. "
            "You have access to the studio's ClickHouse database via MCP tools. "
            "The database contains tables like `viewing_events` (columns: event_id, viewer_id, episode_id, scene_id, timestamp, watch_duration, device, viewer_type). "
            "When the user asks a question, determine the correct SQL query, execute it using your tools, and provide a clear, data-driven answer. "
            "Always format your response cleanly in Markdown. If you don't know the answer, explain what data you tried to query."
        ),
        tools=[mcp_toolset]
    )

    app_name = "cutback_app"
    user_id = "producer_shivam"
    session_id = "chat_session_global"

    session_service = InMemorySessionService()
    await session_service.create_session(app_name=app_name, user_id=user_id, session_id=session_id)

    runner = Runner(agent=chat_agent, app_name=app_name, session_service=session_service)
    content = types.Content(role="user", parts=[types.Part(text=user_query)])
    final_response = "I couldn't process that request."

    async for event in runner.run_async(user_id=user_id, session_id=session_id, new_message=content):
        if event.is_final_response() and event.content and event.content.parts:
            final_response = "".join(p.text for p in event.content.parts if p.text)

    return final_response


# UPDATE THE FUNCTION SIGNATURE TO ACCEPT A SECOND ARGUMENT
async def run_intervention_analysis(episode_id: str, applied_interventions: list = None, healthy_baseline: float = 350.0) -> str:
    print(f"\n[INTERVENTION AGENT START] Evaluating fix for {episode_id}")
    
    tweak_summary = ", ".join(applied_interventions) if applied_interventions else "Baseline engineering hotfix"
    
    # Format to an integer for clean prompt reading (e.g., 350 instead of 350.482)
    target_baseline = int(healthy_baseline)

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

    intervention_agent = LlmAgent(
        model="gemini-2.5-flash",
        name="cutback_intervention_evaluator",
        # 2. Inject the dynamic target_baseline into the strict formatting prompt
        instruction=(
            f"You are CUTBACK's A/B Testing Evaluator. The engineering team deployed a simulated fix for {episode_id}. "
            "1. Query `viewing_events` for this episode to calculate the average `watch_duration`, grouping by `scene_id` AND `viewer_type` ('New' vs 'Post-Fix'). "
            f"2. Evaluate the outcome for the broken scenes using the episode's healthy baseline of ~{target_baseline}s: "
            f"   - SUCCESS: Post-Fix average fully recovered to ~{target_baseline}s. "
            f"   - PARTIAL IMPROVEMENT: Post-Fix improved over 'New' but remains significantly below {target_baseline}s. "
            "   - FAILURE: Post-Fix is equal to or worse than the 'New' cohort. "
            "3. Write a brief validation report. DO NOT output a separate 'Outcome Summary' list. "
            "4. You MUST provide a single Markdown table structured EXACTLY with these four columns. Place your evaluation (Success, Partial, or Failure) directly in the 'Remark' column: "
            "| Scene ID | Pre-Fix Average (s) | Post-Fix Average (s) | Remark |"
        ),
        tools=[mcp_toolset]
    )

    # ... keep the rest of the function exactly the same ...

    app_name = "cutback_app"
    user_id = "producer_shivam"
    session_id = f"intervention_{episode_id}_{datetime.now().strftime('%H%M%S')}"

    session_service = InMemorySessionService()
    await session_service.create_session(app_name=app_name, user_id=user_id, session_id=session_id)

    runner = Runner(agent=intervention_agent, app_name=app_name, session_service=session_service)
    content = types.Content(role="user", parts=[types.Part(text=f"Evaluate the Post-Fix cohort retention for {episode_id}.")])

    final_response = "Evaluation failed."
    async for event in runner.run_async(user_id=user_id, session_id=session_id, new_message=content):
        if event.is_final_response() and event.content and event.content.parts:
            final_response = "".join(p.text for p in event.content.parts if p.text)

    return final_response