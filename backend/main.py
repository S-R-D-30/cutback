# backend/main.py
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from agent import run_investigation

app = FastAPI(title="CUTBACK Agent API")

# Configure CORS to allow your React frontend (typically running on localhost:5173 or 3000) to communicate with this backend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # For hackathon purposes, allow all origins
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class InvestigateRequest(BaseModel):
    query: str

@app.post("/api/investigate")
async def investigate(request: InvestigateRequest):
    try:
        report = await run_investigation(request.query)
        return {"report": report}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/")
def read_root():
    return {"status": "CUTBACK API is running and ready for investigation."}