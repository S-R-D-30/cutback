import { useState, useEffect, useMemo } from 'react';
import { Activity, AlertTriangle, Search, Loader2, BarChart3, Bot, Tv, LayoutDashboard, Settings, Bell, CheckCircle2, ArrowRight, Database, ShieldCheck, SlidersHorizontal, MessageSquare, Send, Sparkles } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar } from 'recharts';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';

interface ChartDataPoint {
  scene: string;
  retention?: number;
  predicted?: number;
  isPrediction?: boolean;
}

interface AlertData {
  episode: string;
  scene: string;
  severity: string;
  message: string;
  drop: number;
}

interface OverviewData {
  episodesScanned: number;
  scenesAnalyzed: number;
  criticalAnomalies: number;
  highAnomalies: number;
  healthyContent: number;
  healthyEpisodes: string[];
  alerts: AlertData[];
}

interface ConfigData {
  dataSource: string;
  host: string;
  status: string;
  thresholds: {
    retentionDropSensitivity: number;
    minimumCohortSize: number;
  }
}

interface InterventionFeature {
  id: string;
  name: string;
  weight: number; // Duration lift in seconds
}

// Helper to make seconds human-readable (e.g., 349s -> 5m 49s)
const formatDuration = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
};

function App() {
  const [activeTab, setActiveTab] = useState<'control-room' | 'investigate' | 'alerts' | 'config' | 'chat'>('control-room');
  const [availableEpisodes, setAvailableEpisodes] = useState<string[]>([]);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [config, setConfig] = useState<ConfigData | null>(null);
  
  const [selectedEpisode, setSelectedEpisode] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [report, setReport] = useState<string | null>(null);
  const [chartData, setChartData] = useState<ChartDataPoint[] | null>(null);
  const [deviceData, setDeviceData] = useState<{device: string, duration: number}[] | null>(null);
  const [worstScene, setWorstScene] = useState<string>('');
  const [chatInput, setChatInput] = useState('');
  const [chatHistory, setChatHistory] = useState<{role: string, content: string}[]>([]);
  const [isChatting, setIsChatting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingConfig, setEditingConfig] = useState({ sensitivity: 35, cohort: 50 });
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const [isDeployingFix, setIsDeployingFix] = useState<boolean>(false);
  const [deployStep, setDeployStep] = useState<string>('');
  const [interventionReport, setInterventionReport] = useState<string | null>(null);
  const [experimentOutcome, setExperimentOutcome] = useState<string | null>(null);

  const [showPrediction, setShowPrediction] = useState<boolean>(false);
  // const [whatIf, setWhatIf] = useState({ suspense: false, conflict: false, twist: false, pacing: false, dialogue: false, payoff: false });

  const [features, setFeatures] = useState<InterventionFeature[]>([]);
  const [activeFeatures, setActiveFeatures] = useState<Record<string, boolean>>({});
  const [newFeatureName, setNewFeatureName] = useState('');
  const [newFeatureWeight, setNewFeatureWeight] = useState(20);
  
  // Initial Fetch & SSE Setup
  useEffect(() => {
    // Fetch episodes, persisted configuration, and persisted intervention registry
    Promise.all([
      fetch(`${API_BASE_URL}/api/episodes`),
      fetch(`${API_BASE_URL}/api/config`),
      fetch(`${API_BASE_URL}/api/interventions`)
    ])
    .then(async ([epRes, confRes, interventionRes]) => {
      if (!epRes.ok) throw new Error(`Episodes request failed: ${epRes.status}`);
      if (!confRes.ok) throw new Error(`Configuration request failed: ${confRes.status}`);
      if (!interventionRes.ok) throw new Error(`Intervention registry request failed: ${interventionRes.status}`);

      const epData = await epRes.json();
      const confData = await confRes.json();
      const interventionData = await interventionRes.json();

      setAvailableEpisodes(epData.episodes);
      setConfig(confData);
      setEditingConfig({
        sensitivity: confData.thresholds.retentionDropSensitivity,
        cohort: confData.thresholds.minimumCohortSize
      });
      setFeatures(interventionData.interventions || []);
      setSelectedEpisode(prev => (!prev && epData.episodes.length > 0) ? epData.episodes[epData.episodes.length - 1] : prev);
    })
    .catch(err => console.error("Failed initial fetch", err));

    // SSE Connection
    const eventSource = new EventSource(`${API_BASE_URL}/api/overview/stream`);
    eventSource.onmessage = (event) => {
      const liveData = JSON.parse(event.data);
      setOverview(liveData);
    };
    eventSource.onerror = (error) => {
      console.error("SSE Connection Error", error);
      eventSource.close();
    };
    return () => eventSource.close();
  }, []);

  const runInvestigation = async (episodeToRun: string = selectedEpisode) => {
    setLoading(true); setError(null); setReport(null); setChartData(null);
    setDeviceData(null); setWorstScene('');
    setSelectedEpisode(episodeToRun);
    setActiveTab('investigate');
    setIsDeployingFix(false);
    setInterventionReport(null);
    setDeployStep('');
    setExperimentOutcome(null);
    
    try {
      const response = await fetch(`${API_BASE_URL}/api/investigate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ episode_id: episodeToRun }),
      });
      if (!response.ok) throw new Error(`Investigation failed: ${response.statusText}`);
      const data = await response.json();
      setReport(data.report); 
      setChartData(data.chartData);
      setDeviceData(data.deviceData);
      setWorstScene(data.worstScene);
    } catch (err) {
      if (err instanceof Error) setError(err.message);
      else setError("An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  };

  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const userMessage = chatInput;
    setChatHistory(prev => [...prev, { role: 'user', content: userMessage }]);
    setChatInput('');
    setIsChatting(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: userMessage }),
      });
      const data = await response.json();
      setChatHistory(prev => [...prev, { role: 'ai', content: data.reply }]);
    } catch (err) {
      console.error("Chat query failed:", err);
      setChatHistory(prev => [...prev, { role: 'ai', content: "Error connecting to CUTBACK agent." }]);
    } finally {
      setIsChatting(false);
    }
  };

  const alertCount = overview?.alerts.length || 0;

  const handleSaveConfig = async () => {
    setIsSavingConfig(true);
    setSaveSuccess(false);

    try {
      const response = await fetch(`${API_BASE_URL}/api/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          retentionDropSensitivity: editingConfig.sensitivity,
          minimumCohortSize: editingConfig.cohort
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.detail || `Configuration save failed: ${response.status}`);
      }

      // Refresh from the database response so the UI always reflects persisted values.
      if (data.thresholds) {
        setConfig(prev => prev ? { ...prev, thresholds: data.thresholds } : prev);
        setEditingConfig({
          sensitivity: data.thresholds.retentionDropSensitivity,
          cohort: data.thresholds.minimumCohortSize
        });
      }

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      console.error("Failed to save config", err);
      setError(err instanceof Error ? err.message : "Failed to save configuration.");
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleAddIntervention = async () => {
    const trimmedName = newFeatureName.trim();
    if (!trimmedName || newFeatureWeight < 0) return;

    const newIntervention: InterventionFeature = {
      id: `custom_${Date.now()}`,
      name: trimmedName,
      weight: newFeatureWeight
    };

    try {
      const response = await fetch(`${API_BASE_URL}/api/interventions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newIntervention)
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.detail || `Failed to add intervention: ${response.status}`);
      }

      setFeatures(data.interventions || []);
      setNewFeatureName('');
      setNewFeatureWeight(20);
    } catch (err) {
      console.error("Failed to add intervention", err);
      setError(err instanceof Error ? err.message : "Failed to add intervention.");
    }
  };

  const handleRemoveIntervention = async (id: string) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/interventions/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.detail || `Failed to remove intervention: ${response.status}`);
      }

      setFeatures(data.interventions || []);
      setActiveFeatures(prev => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    } catch (err) {
      console.error("Failed to remove intervention", err);
      setError(err instanceof Error ? err.message : "Failed to remove intervention.");
    }
  };

  const handleDeployFix = async () => {
  setIsDeployingFix(true);
  setInterventionReport(null);
  setDeployStep('initializing');

  try {
    await new Promise(r => setTimeout(r, 1500));
    setDeployStep('collecting');

    // Collect all active features to pass to backend
    const appliedList = features.filter(f => activeFeatures[f.id]);

    const response = await fetch(`${API_BASE_URL}/api/deploy-fix`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        episode_id: selectedEpisode,
        interventions: appliedList
      }),
    });
    if (!response.ok) throw new Error("Failed to deploy fix");

    setDeployStep('validating');
    const data = await response.json();
    setInterventionReport(data.interventionReport);
    setExperimentOutcome(data.outcome);
  } catch (err) {
    console.error(err);
    setInterventionReport("Failed to run intervention A/B test.");
  } finally {
    setIsDeployingFix(false);
    setDeployStep('');
  }
};

  // Dynamically calculate future trajectory based on math AND What-If toggles
  const displayChartData = useMemo(() => {
  if (!chartData || chartData.length === 0) return [];
  if (!showPrediction) return chartData;

  const extended = [...chartData];
  const lastPoint = extended[extended.length - 1];
  const secondLast = extended[extended.length - 2] || lastPoint;

  const lastRetention = lastPoint.retention ?? 0;
  const secondLastRetention = secondLast.retention ?? lastRetention;

  let delta = (lastRetention - secondLastRetention) || 0;

  // DYNAMIC MODIFIERS: Sum up weights of all active configured features
  features.forEach((feat) => {
    if (activeFeatures[feat.id]) {
      delta += feat.weight;
    }
  });

  extended[extended.length - 1] = { ...lastPoint, predicted: lastRetention };

  for (let i = 1; i <= 3; i++) {
    const nextVal = Math.min(355, Math.max(0, lastRetention + (delta * i)));
    const lastSceneNum = parseInt(lastPoint.scene.replace('S', ''));
    const nextSceneStr = `S${String(lastSceneNum + i).padStart(2, '0')}`;

    extended.push({
      scene: nextSceneStr,
      retention: undefined as unknown as number,
      predicted: nextVal,
      isPrediction: true
    });
  }
  return extended;
}, [chartData, showPrediction, activeFeatures, features]);

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-gray-100 flex font-sans">
      
      {/* SIDEBAR */}
      <aside className="w-64 border-r border-gray-800 bg-[#0f0f11] p-6 hidden md:flex flex-col gap-8">
        <div className="flex items-center gap-3">
          <Activity className="w-8 h-8 text-red-500" />
          <h1 className="text-2xl font-bold tracking-tight">CUTBACK</h1>
        </div>
        <nav className="flex flex-col gap-2 text-sm font-medium">
          <button onClick={() => setActiveTab('control-room')} className={`flex items-center gap-3 p-3 rounded-md transition-colors w-full text-left ${activeTab === 'control-room' ? 'bg-gray-800 text-white' : 'text-gray-400 hover:text-white hover:bg-gray-800/50'}`}>
            <LayoutDashboard className="w-5 h-5"/> System Overview
          </button>
          <button onClick={() => setActiveTab('investigate')} className={`flex items-center gap-3 p-3 rounded-md transition-colors w-full text-left ${activeTab === 'investigate' ? 'bg-gray-800 text-white' : 'text-gray-400 hover:text-white hover:bg-gray-800/50'}`}>
            <Search className="w-5 h-5"/> Deep Investigation
          </button>
          <button onClick={() => setActiveTab('alerts')} className={`flex items-center gap-3 p-3 rounded-md transition-colors w-full text-left ${activeTab === 'alerts' ? 'bg-gray-800 text-white' : 'text-gray-400 hover:text-white hover:bg-gray-800/50'}`}>
            <Bell className="w-5 h-5"/> Active Alerts 
            {alertCount > 0 && <span className="ml-auto bg-red-600 text-white text-xs px-2 py-0.5 rounded-full">{alertCount}</span>}
          </button>
          <button onClick={() => setActiveTab('config')} className={`flex items-center gap-3 p-3 rounded-md transition-colors w-full text-left ${activeTab === 'config' ? 'bg-gray-800 text-white' : 'text-gray-400 hover:text-white hover:bg-gray-800/50'}`}>
            <Settings className="w-5 h-5"/> Configuration
          </button>
          <button onClick={() => setActiveTab('chat')} className={`flex items-center gap-3 p-3 rounded-md transition-colors w-full text-left ${activeTab === 'chat' ? 'bg-gray-800 text-white' : 'text-gray-400 hover:text-white hover:bg-gray-800/50'}`}>
            <MessageSquare className="w-5 h-5"/> Ask CUTBACK
          </button>
        </nav>
      </aside>

      {/* MAIN CONTENT AREA */}
      <main className="flex-1 p-8 overflow-y-auto">
        
        {/* VIEW: CONTROL ROOM */}
        {activeTab === 'control-room' && (
          <div className="max-w-6xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <header>
              <h2 className="text-3xl font-bold">Autonomous Monitoring</h2>
              <p className="text-gray-500 mt-1">CUTBACK is continuously scanning telemetry for audience drop-offs.</p>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              <div className="bg-[#141417] border border-gray-800 p-5 rounded-xl">
                <p className="text-sm text-gray-500 mb-1">Episodes Scanned</p>
                <p className="text-3xl font-bold">{overview ? overview.episodesScanned : <Loader2 className="w-6 h-6 animate-spin"/>}</p>
              </div>
              <div className="bg-[#141417] border border-gray-800 p-5 rounded-xl">
                <p className="text-sm text-gray-500 mb-1">Scenes Analyzed</p>
                <p className="text-3xl font-bold">{overview ? overview.scenesAnalyzed : <Loader2 className="w-6 h-6 animate-spin"/>}</p>
              </div>
              <div className="bg-[#141417] border border-red-900/30 p-5 rounded-xl flex items-center justify-between">
                <div>
                  <p className="text-sm text-red-400 mb-1">Total Anomalies</p>
                  <p className="text-3xl font-bold text-red-500">{overview ? overview.criticalAnomalies + overview.highAnomalies : 0}</p>
                </div>
                <AlertTriangle className="w-8 h-8 text-red-500 opacity-50" />
              </div>
              <div className="bg-[#141417] border border-green-900/30 p-5 rounded-xl flex items-center justify-between">
                <div>
                  <p className="text-sm text-green-400 mb-1">Healthy Content</p>
                  <p className="text-3xl font-bold text-green-500">{overview ? overview.healthyContent : 0}</p>
                </div>
                <CheckCircle2 className="w-8 h-8 text-green-500 opacity-50" />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* ALERTS COLUMN */}
              <div>
                <h3 className="text-xl font-semibold mb-4 border-b border-gray-800 pb-2 flex items-center gap-2"><AlertTriangle className="w-5 h-5 text-red-500"/> Active Alerts</h3>
                <div className="space-y-4">
                  {!overview ? (
                     <div className="flex flex-col items-center gap-2 py-4">
                       <p className="text-gray-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin"/> Scanning catalog...</p>
                       <p className="text-xs text-gray-600 font-mono">Establishing secure connection to ClickHouse Cloud...</p>
                     </div>
                  ) : overview.alerts.length === 0 ? (
                     <p className="text-green-500 flex items-center gap-2"><CheckCircle2 className="w-4 h-4"/> Catalog is healthy. No anomalies detected.</p>
                  ) : (
                    overview.alerts.map((alert, idx) => (
                      <div key={idx} className="bg-[#141417] border border-red-900/50 p-4 rounded-xl flex flex-col justify-between gap-4 shadow-lg">
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-white text-xs font-bold px-2 py-0.5 rounded bg-red-600">{alert.severity}</span>
                            <h4 className="text-md font-bold">Episode {alert.episode.replace('E', '')} • Scene {alert.scene.split('_')[1]}</h4>
                          </div>
                          <p className="text-gray-400 text-sm">{alert.message}</p>
                        </div>
                        <button onClick={() => runInvestigation(alert.episode)} className="w-full flex justify-center items-center gap-2 bg-gray-800 hover:bg-gray-700 px-4 py-2 rounded-lg text-sm font-medium transition">
                          Auto-Investigate <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* HEALTHY CONTENT COLUMN */}
              <div>
                <h3 className="text-xl font-semibold mb-4 border-b border-gray-800 pb-2 flex items-center gap-2"><CheckCircle2 className="w-5 h-5 text-green-500"/> Verified Healthy Content</h3>
                <div className="space-y-4">
                  {!overview ? (
                    <p className="text-gray-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin"/> Evaluating baseline...</p>
                  ) : overview.healthyEpisodes.length === 0 ? (
                    <p className="text-gray-500">No episodes are currently passing all healthy baseline thresholds.</p>
                  ) : (
                    overview.healthyEpisodes.map((ep, idx) => (
                      <div key={idx} className="bg-[#141417] border border-green-900/30 p-4 rounded-xl flex items-center justify-between gap-4 shadow-lg">
                        <div>
                          <h4 className="text-md font-bold text-gray-200">Episode {ep.replace('E', '')}</h4>
                          <p className="text-green-400 text-sm">Consistent scene retention</p>
                        </div>
                        <button onClick={() => runInvestigation(ep)} className="flex items-center gap-2 bg-gray-800 hover:bg-gray-700 px-4 py-2 rounded-lg text-sm font-medium transition whitespace-nowrap">
                          View Diagnostics
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW: DEEP INVESTIGATION */}
        {activeTab === 'investigate' && (
          <div className="max-w-6xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-800 pb-6">
              <div>
                <h2 className="text-3xl font-bold">Deep Investigation</h2>
                <p className="text-gray-500 mt-1">Agentic root-cause analysis via Model Context Protocol.</p>
              </div>
              
              <div className="flex items-center gap-4 bg-[#141417] p-2 rounded-lg border border-gray-800">
                <div className="flex items-center gap-2 px-3 border-r border-gray-700">
                  <Tv className="w-5 h-5 text-gray-400" />
                  <select 
                    value={selectedEpisode}
                    onChange={(e) => setSelectedEpisode(e.target.value)}
                    disabled={loading || availableEpisodes.length === 0}
                    className="bg-transparent text-white font-medium focus:outline-none cursor-pointer disabled:opacity-50"
                  >
                    {availableEpisodes.map((ep) => (
                      <option key={ep} value={ep} className="bg-gray-900">Episode {ep.replace('E', '')}</option>
                    ))}
                  </select>
                </div>
                <button 
                  onClick={() => runInvestigation(selectedEpisode)}
                  disabled={loading || !selectedEpisode}
                  className="bg-red-600 hover:bg-red-700 text-white font-medium py-2 px-6 rounded transition-colors flex items-center gap-2 disabled:opacity-50"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  {loading ? 'Agent Investigating...' : 'Force Diagnostic'}
                </button>
              </div>
            </header>

            {error && (
              <div className="bg-red-950/50 border border-red-900 text-red-200 p-4 rounded-lg flex items-start gap-3 shadow-lg">
                <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                <p>{error}</p>
              </div>
            )}

            {/* Honest Agent Loading State */}
            {loading && (
              <div className="bg-[#141417] border border-gray-800 rounded-xl p-8 flex flex-col items-center justify-center text-center space-y-6 h-[400px]">
                <div className="relative">
                  <Bot className="w-16 h-16 text-red-500 animate-pulse" />
                  <div className="absolute top-0 left-0 w-full h-full border-4 border-red-500 rounded-full animate-ping opacity-20"></div>
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl font-bold text-gray-200">Director Agent Active</h3>
                  <p className="text-red-400 font-mono text-sm h-6">Autonomously querying ClickHouse via MCP...</p>
                </div>
              </div>
            )}

            {!loading && report && chartData && (
              <div className="flex flex-col gap-8 animate-in fade-in duration-700">
                
                {/* ROW 1: VISUAL DIAGNOSTICS (2/3 & 1/3 Split) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                  
                  {/* MAIN CHART */}
                  <div className="lg:col-span-8 bg-[#141417] border border-gray-800 rounded-xl p-6 shadow-2xl flex flex-col min-w-0">
                    <div className="flex justify-between items-start mb-2">
                      <div>
                        <h3 className="text-lg font-semibold text-gray-200 flex items-center gap-2">
                          <BarChart3 className="w-5 h-5 text-red-400" />
                          Audience Retention Curve ({selectedEpisode})
                        </h3>
                        <p className="text-sm text-gray-500 mt-1 mb-6">Average watch duration across all demographic segments per scene.</p>
                      </div>
                      
                      {/* PREDICTION TOGGLE BUTTON */}
                      <button 
                        onClick={() => setShowPrediction(!showPrediction)}
                        className={`text-xs px-4 py-2 rounded-lg font-medium border transition-all flex items-center gap-2 shadow-lg ${showPrediction ? 'bg-amber-500/20 border-amber-500/50 text-amber-400 shadow-amber-900/20' : 'bg-[#0f0f11] border-gray-700 text-gray-400 hover:text-gray-200 hover:border-gray-500'}`}
                      >
                         <Sparkles className="w-4 h-4"/> {showPrediction ? 'Prediction Active' : 'Forecast Risk'}
                      </button>
                    </div>

                    <div className="h-[350px] w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={displayChartData} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                          <defs>
                            <linearGradient id="colorRetention" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor={selectedEpisode === 'E05' ? "#10b981" : "#ef4444"} stopOpacity={0.3}/>
                              <stop offset="95%" stopColor={selectedEpisode === 'E05' ? "#10b981" : "#ef4444"} stopOpacity={0}/>
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="#374151" vertical={false} />
                          <XAxis dataKey="scene" stroke="#9ca3af" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(val) => `Scene ${String(val).replace('S', '')}`} dy={10} />
                          <YAxis stroke="#9ca3af" fontSize={12} tickLine={false} axisLine={false} domain={[0, 360]} tickFormatter={formatDuration} />
                          <Tooltip 
                            formatter={(value: string | number | readonly (string | number)[] | undefined, name: string | number | undefined) => {
                              const val = Array.isArray(value) ? value[0] : value;
                              return [formatDuration(Number(val) || 0), name === 'predicted' ? 'Predicted Watch Time' : 'Avg Watch Time'];
                            }}
                            labelFormatter={(label: unknown) => `Scene ${String(label || '').replace('S', '')}`}
                            contentStyle={{ backgroundColor: '#111827', borderColor: '#374151', borderRadius: '8px' }} 
                            itemStyle={{ color: '#fff' }}
                          />
                          
                          {/* REAL DATA LINE */}
                          <Area type="monotone" dataKey="retention" name="Avg Watch Time" stroke={selectedEpisode === 'E05' ? "#10b981" : "#ef4444"} strokeWidth={3} fillOpacity={1} fill="url(#colorRetention)" />
                          
                          {/* PREDICTIVE DATA LINE (Dashed Amber) */}
                          {showPrediction && (
                            <Area type="monotone" dataKey="predicted" name="Predicted Watch Time" stroke="#f59e0b" strokeWidth={3} strokeDasharray="5 5" fillOpacity={0} />
                          )}
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* MINI CHART */}
                  {deviceData && deviceData.length > 0 && (
                    <div className="lg:col-span-4 bg-[#141417] border border-gray-800 rounded-xl p-6 shadow-2xl flex flex-col min-w-0">
                       <h3 className="text-lg font-semibold text-gray-200 mb-2 flex items-center gap-2">
                          <Tv className="w-5 h-5 text-indigo-400" />
                          Device Diagnostic
                       </h3>
                       <p className="text-sm text-gray-500 mb-6">Worst Scene (Scene {worstScene.replace('S', '')}) isolation.</p>
                       <div className="flex-1 w-full min-w-0 flex items-center justify-center min-h-[250px]">
                         <ResponsiveContainer width="100%" height="100%">
                           <BarChart 
                              data={deviceData.map((d: { device: string; duration: number }) => ({...d, fill: d.device === 'TV' ? '#6366f1' : '#ec4899'}))} 
                              margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                           >
                             <CartesianGrid strokeDasharray="3 3" stroke="#374151" vertical={false} />
                             <XAxis dataKey="device" type="category" stroke="#9ca3af" tick={{ fill: '#e5e7eb', fontSize: 12 }} tickLine={false} axisLine={false} dy={10} />
                             <YAxis type="number" stroke="#9ca3af" fontSize={12} tickLine={false} axisLine={false} domain={[0, 360]} tickFormatter={formatDuration} />
                             <Tooltip 
                                cursor={{fill: '#1f2937'}}
                                formatter={(value: string | number | readonly (string | number)[] | undefined) => {
                                  const val = Array.isArray(value) ? value[0] : value;
                                  return [formatDuration(Number(val) || 0), "Avg Watch Time"];
                                }}
                                contentStyle={{ backgroundColor: '#111827', borderColor: '#374151', borderRadius: '8px' }}
                                itemStyle={{ color: '#e5e7eb' }}
                                labelStyle={{ color: '#ffffff', fontWeight: 'bold' }}
                             />
                             <Bar dataKey="duration" radius={[4, 4, 0, 0]} barSize={40} />
                           </BarChart>
                         </ResponsiveContainer>
                       </div>
                    </div>
                  )}
                </div>

                {/* ROW 2: INTERVENTION LOOP & INTELLIGENCE LOG */}
                <div className="bg-[#141417] border border-gray-800 rounded-xl shadow-2xl flex flex-col min-w-0 overflow-hidden">
                  
                  {/* The A/B Testing Section (Moved Above Log) */}
                  <div className="bg-[#0f0f11] p-8">
                    <div className="w-full">
                      <h4 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
                        <Settings className="w-5 h-5 text-indigo-500"/>
                        A/B Testing & Validation
                      </h4>
                      <p className="text-sm text-gray-400 mb-6">Deploy a simulated engineering fix and autonomously evaluate pre-patch vs. post-patch cohort retention.</p>
                      
                      {/* THE WHAT-IF COMPOSER - Always visible if prediction is active */}
                      {showPrediction && (
                        <div className="mb-6 bg-gray-900/50 border border-gray-800 rounded-xl p-5 shadow-inner">
                          <h5 className="text-sm font-bold text-gray-300 mb-4 flex items-center gap-2">
                            <Sparkles className="w-4 h-4 text-amber-500"/> Simulate Content Adjustments
                          </h5>
                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                            {features.map((feat) => (
                              <label key={feat.id} className="flex items-center gap-2 text-sm text-gray-400 cursor-pointer hover:text-gray-200 transition-colors">
                                <input
                                  type="checkbox"
                                  checked={!!activeFeatures[feat.id]}
                                  onChange={(e) => setActiveFeatures(prev => ({ ...prev, [feat.id]: e.target.checked }))}
                                  className="rounded bg-gray-800 border-gray-700 text-indigo-500 focus:ring-indigo-500/50 w-4 h-4"
                                />
                                {feat.name} <span className="text-xs text-indigo-400 font-mono">(+{feat.weight}s)</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Redo Button visible when not deploying */}
                      {!isDeployingFix && (
                        <button 
                          onClick={handleDeployFix}
                          className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-8 py-3 rounded-lg transition flex items-center gap-2 shadow-lg shadow-indigo-900/20 w-fit"
                        >
                          <Settings className="w-4 h-4"/> {interventionReport ? 'Run Another Experiment' : 'Run Intervention Experiment'}
                        </button>
                      )}

                      {isDeployingFix && (
                        <div className="mt-6 bg-gray-900/50 border border-gray-800 rounded-xl p-6 font-mono text-sm text-gray-300 w-full max-w-2xl">
                           <div className="flex items-center gap-2 mb-4 text-indigo-400 font-bold uppercase">
                             <Loader2 className="w-4 h-4 animate-spin"/> 
                             {deployStep === 'initializing' ? 'Experiment Initialized' : deployStep === 'collecting' ? 'Collecting Telemetry...' : 'Validating Results...'}
                           </div>
                           <div className="grid grid-cols-2 gap-4 mb-4">
                              <div><span className="text-gray-500">Control Cohort:</span> 1,000 viewers</div>
                              <div><span className="text-gray-500">Post-Fix Cohort:</span> 1,000 viewers</div>
                           </div>
                           {deployStep === 'collecting' && (
                             <div className="w-full bg-gray-800 rounded-full h-2.5 overflow-hidden">
                               <div className="bg-indigo-500 h-2.5 rounded-full animate-[pulse_1s_ease-in-out_infinite]" style={{ width: '60%' }}></div>
                             </div>
                           )}
                        </div>
                      )}

                      {!isDeployingFix && interventionReport && (
                        <div className={`mt-6 border rounded-xl p-6 shadow-inner w-full ${experimentOutcome === 'SUCCESS' ? 'bg-green-950/30 border-green-900' : experimentOutcome === 'PARTIAL' ? 'bg-yellow-950/30 border-yellow-900' : 'bg-red-950/30 border-red-900'}`}>
                          <h4 className={`font-bold mb-4 flex items-center gap-2 text-lg ${experimentOutcome === 'SUCCESS' ? 'text-green-400' : experimentOutcome === 'PARTIAL' ? 'text-yellow-400' : 'text-red-400'}`}>
                            {experimentOutcome === 'SUCCESS' ? <CheckCircle2 className="w-5 h-5"/> : <AlertTriangle className="w-5 h-5"/>}
                            {experimentOutcome === 'SUCCESS' ? 'Result: Intervention Validated' : experimentOutcome === 'PARTIAL' ? 'Result: Partial Improvement' : 'Result: Intervention Failed'}
                          </h4>
                          <div className="prose prose-invert prose-sm text-gray-300 max-w-none overflow-x-auto leading-relaxed">
                             <ReactMarkdown 
                               remarkPlugins={[remarkGfm]} 
                               components={{ 
                                 table: (props) => <div className="mt-4 overflow-x-auto"><table className="w-full text-left border-collapse" {...{ ...props, node: undefined }} /></div>, 
                                 th: (props) => <th className={`border-b pb-3 pr-4 font-semibold text-xs uppercase tracking-wider ${experimentOutcome === 'SUCCESS' ? 'border-green-800/50 text-green-400' : experimentOutcome === 'PARTIAL' ? 'border-yellow-800/50 text-yellow-400' : 'border-red-800/50 text-red-400'}`} {...{ ...props, node: undefined }} />, 
                                 td: (props) => <td className={`py-3 pr-4 border-b text-sm font-mono ${experimentOutcome === 'SUCCESS' ? 'border-green-900/20 text-green-100' : experimentOutcome === 'PARTIAL' ? 'border-yellow-900/20 text-yellow-100' : 'border-red-900/20 text-red-100'}`} {...{ ...props, node: undefined }} /> 
                               }}
                             >
                                {interventionReport || ''}
                             </ReactMarkdown>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* The AI Report (Moved Below Testing) */}
                  <div className="border-t border-gray-800 p-8">
                    <h3 className="text-2xl font-bold text-white mb-6 flex items-center gap-3">
                      <Bot className="w-7 h-7 text-red-500" />
                      Director's Intelligence Log
                    </h3>
                    <div className="prose prose-invert prose-red max-w-4xl text-base text-gray-300 leading-loose prose-p:mb-6 prose-headings:mt-8 prose-strong:text-white">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {report}
                      </ReactMarkdown>
                    </div>
                  </div>

                </div>
              </div>
            )}
          </div>
        )}

        {/* VIEW: ALERTS LIST */}
        {activeTab === 'alerts' && (
          <div className="max-w-6xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <header>
              <h2 className="text-3xl font-bold">Active Alerts</h2>
              <p className="text-gray-500 mt-1">Anomalies currently awaiting agent investigation.</p>
            </header>
            <div className="space-y-4">
              {!overview || overview.alerts.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-[40vh] text-gray-500 space-y-4">
                  <CheckCircle2 className="w-16 h-16 opacity-20 text-green-500" />
                  <h2 className="text-2xl font-semibold text-gray-300">All Clear</h2>
                  <p>No critical or high severity alerts at this time.</p>
                </div>
              ) : (
                overview.alerts.map((alert, idx) => (
                  <div key={idx} className={`bg-[#141417] border ${alert.severity === 'CRITICAL' ? 'border-red-900/50 shadow-red-900/5' : 'border-orange-900/50 shadow-orange-900/5'} p-5 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-lg`}>
                    <div className="flex items-start gap-4">
                      <div className={`p-3 rounded-lg ${alert.severity === 'CRITICAL' ? 'bg-red-500/10' : 'bg-orange-500/10'}`}>
                        {alert.severity === 'CRITICAL' ? <Activity className="w-6 h-6 text-red-500"/> : <Tv className="w-6 h-6 text-orange-500"/>}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className={`text-white text-xs font-bold px-2 py-0.5 rounded ${alert.severity === 'CRITICAL' ? 'bg-red-600' : 'bg-orange-600'}`}>
                            {alert.severity}
                          </span>
                          <h4 className="text-lg font-bold">Episode {alert.episode?.replace('E', '') || alert.episode} • Scene {alert.scene?.includes('_') ? alert.scene.split('_')[1] : alert.scene}</h4>
                        </div>
                        <p className="text-gray-400 text-sm mt-1">{alert.message}</p>
                      </div>
                    </div>
                    <button onClick={() => runInvestigation(alert.episode)} className="flex items-center gap-2 bg-gray-800 hover:bg-gray-700 px-4 py-2 rounded-lg text-sm font-medium transition whitespace-nowrap">
                      Auto-Investigate <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* VIEW: CONFIGURATION */}
        {activeTab === 'config' && (
          <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <header>
              <h2 className="text-3xl font-bold">System Configuration</h2>
              <p className="text-gray-500 mt-1">Manage data sources, thresholds, and agent behaviors.</p>
            </header>

            <div className="grid gap-6">
              <div className="bg-[#141417] border border-gray-800 p-6 rounded-xl space-y-4">
                <h3 className="text-lg font-semibold flex items-center gap-2"><Database className="w-5 h-5 text-blue-400"/> Data Source Connection</h3>
                <div className="flex items-center justify-between p-4 bg-gray-900/50 rounded-lg border border-gray-800">
                  <div>
                    <p className="font-medium text-white">{config ? config.dataSource : <Loader2 className="w-4 h-4 animate-spin"/>}</p>
                    <p className="text-sm text-gray-500">Host: {config ? config.host : 'Loading...'}</p>
                  </div>
                  <span className="flex items-center gap-1 text-green-500 bg-green-500/10 px-3 py-1 rounded-full text-sm font-medium">
                    <ShieldCheck className="w-4 h-4"/> {config ? config.status : 'Connecting...'}
                  </span>
                </div>
              </div>

              <div className="bg-[#141417] border border-gray-800 p-6 rounded-xl space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold flex items-center gap-2"><SlidersHorizontal className="w-5 h-5 text-purple-400"/> Agent Anomaly Thresholds</h3>
                  {saveSuccess && <span className="text-sm text-green-500 flex items-center gap-1"><CheckCircle2 className="w-4 h-4"/> Saved successfully</span>}
                </div>
                
                <div className="space-y-4">
                  <div className="p-4 bg-gray-900/50 rounded-lg border border-gray-800 flex justify-between items-center">
                    <div className="w-2/3">
                      <p className="font-medium text-white">Retention Drop Sensitivity (%)</p>
                      <p className="text-sm text-gray-500 mt-1">Triggers an alert if scene retention drops by this percentage sequentially.</p>
                    </div>
                    <input 
                      type="number" 
                      value={editingConfig.sensitivity}
                      onChange={(e) => setEditingConfig({...editingConfig, sensitivity: parseInt(e.target.value) || 0})}
                      className="w-24 bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white font-mono text-center focus:outline-none focus:border-purple-500"
                    />
                  </div>
                  
                  <div className="p-4 bg-gray-900/50 rounded-lg border border-gray-800 flex justify-between items-center">
                    <div className="w-2/3">
                      <p className="font-medium text-white">Minimum Cohort Size</p>
                      <p className="text-sm text-gray-500 mt-1">Required viewers before the agent considers data statistically significant.</p>
                    </div>
                    <input 
                      type="number" 
                      value={editingConfig.cohort}
                      onChange={(e) => setEditingConfig({...editingConfig, cohort: parseInt(e.target.value) || 0})}
                      className="w-24 bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white font-mono text-center focus:outline-none focus:border-purple-500"
                    />
                  </div>

                  <div className="flex justify-end pt-2">
                    <button 
                      onClick={handleSaveConfig}
                      disabled={isSavingConfig}
                      className="bg-purple-600 hover:bg-purple-700 text-white px-6 py-2 rounded-lg font-medium transition-colors flex items-center gap-2 disabled:opacity-50"
                    >
                      {isSavingConfig ? <Loader2 className="w-4 h-4 animate-spin"/> : <Settings className="w-4 h-4"/>}
                      {isSavingConfig ? 'Applying...' : 'Apply Thresholds'}
                    </button>
                  </div>
                </div>
              </div>

              {/* INTERVENTION REGISTRY CARD */}
              <div className="bg-[#141417] border border-gray-800 p-6 rounded-xl space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-semibold flex items-center gap-2 text-white">
                      <Sparkles className="w-5 h-5 text-amber-400"/> Content Intervention Registry
                    </h3>
                    <p className="text-sm text-gray-500 mt-1">Configure narrative levers and retention recovery weights available to the director.</p>
                  </div>
                </div>

                {/* Existing Parameters List */}
                <div className="space-y-3">
                  {features.length === 0 ? (
                    <p className="text-sm text-gray-500">No intervention levers are configured.</p>
                  ) : features.map((feat) => (
                    <div key={feat.id} className="p-3 bg-gray-900/50 rounded-lg border border-gray-800 flex justify-between items-center">
                      <div>
                        <p className="font-medium text-white text-sm">{feat.name}</p>
                        <span className="text-xs text-amber-400 font-mono">Projected Impact: +{feat.weight}s retention</span>
                      </div>
                      <button
                        onClick={() => handleRemoveIntervention(feat.id)}
                        className="text-xs text-red-400 hover:text-red-300 transition-colors px-2 py-1 bg-red-950/30 border border-red-900/50 rounded"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>

                {/* Add Parameter Form */}
                <div className="pt-3 border-t border-gray-800 flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    placeholder="Intervention Name (e.g. Introduce Cliffhanger)"
                    value={newFeatureName}
                    onChange={(e) => setNewFeatureName(e.target.value)}
                    className="flex-1 bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      value={newFeatureWeight}
                      onChange={(e) => setNewFeatureWeight(parseInt(e.target.value) || 0)}
                      className="w-20 bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white font-mono text-center focus:outline-none focus:border-amber-500"
                      title="Weight in seconds"
                    />
                    <span className="text-xs text-gray-500">sec</span>
                    <button
                      onClick={handleAddIntervention}
                      className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition whitespace-nowrap"
                    >
                      Add Lever
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW: ASK CUTBACK (CHAT) */}
        {activeTab === 'chat' && (
          <div className="max-w-4xl mx-auto flex flex-col h-[80vh] animate-in fade-in slide-in-from-bottom-4 duration-500">
            <header className="mb-6">
              <h2 className="text-3xl font-bold">Ask CUTBACK</h2>
              <p className="text-gray-500 mt-1">Query your telemetry database using natural language.</p>
            </header>

            <div className="flex-1 bg-[#141417] border border-gray-800 rounded-t-xl p-6 overflow-y-auto space-y-6">
              {chatHistory.length === 0 ? (
                <div className="text-center text-gray-500 mt-20">
                  <Bot className="w-16 h-16 mx-auto mb-4 opacity-20" />
                  <p>Try asking: "Which episode has the lowest overall watch duration?"</p>
                </div>
              ) : (
                chatHistory.map((msg, idx) => (
                  <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[80%] p-4 rounded-xl ${msg.role === 'user' ? 'bg-red-600 text-white' : 'bg-gray-800 text-gray-200 border border-gray-700'}`}>
                      {msg.role === 'user' ? msg.content : (
                        <div className="prose prose-invert prose-sm"><ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown></div>
                      )}
                    </div>
                  </div>
                ))
              )}
              {isChatting && (
                <div className="flex justify-start">
                  <div className="bg-gray-800 border border-gray-700 p-4 rounded-xl flex items-center gap-3">
                    <Loader2 className="w-4 h-4 animate-spin text-red-500" />
                    <span className="text-sm text-gray-400">Agent querying ClickHouse...</span>
                  </div>
                </div>
              )}
            </div>

            <form onSubmit={handleChatSubmit} className="bg-[#141417] border-x border-b border-gray-800 rounded-b-xl p-4 flex gap-4">
              <input 
                type="text" 
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask a question about your audience data..."
                className="flex-1 bg-gray-900 border border-gray-700 rounded-lg px-4 py-2 text-white focus:outline-none focus:border-red-500 transition-colors"
                disabled={isChatting}
              />
              <button 
                type="submit" 
                disabled={isChatting || !chatInput.trim()}
                className="bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white px-6 py-2 rounded-lg font-medium transition-colors flex items-center gap-2"
              >
                <Send className="w-4 h-4" /> Send
              </button>
            </form>
          </div>
        )}

      </main>
    </div>
  );
}

export default App;