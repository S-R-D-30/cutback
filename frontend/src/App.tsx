import { useState, useEffect } from 'react';
import { Activity, AlertTriangle, Search, Loader2, BarChart3, Bot, Tv, LayoutDashboard, Settings, Bell, CheckCircle2, ArrowRight, Database, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';

interface ChartDataPoint {
  scene: string;
  retention: number;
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
  alerts: AlertData[];
}

function App() {
  const [activeTab, setActiveTab] = useState<'control-room' | 'investigate' | 'alerts' | 'config'>('control-room');
  const [availableEpisodes, setAvailableEpisodes] = useState<string[]>([]);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  
  const [selectedEpisode, setSelectedEpisode] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [report, setReport] = useState<string | null>(null);
  const [chartData, setChartData] = useState<ChartDataPoint[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Fetch episodes and system overview on mount
  useEffect(() => {
    const fetchData = async () => {
      try {
        const [episodesRes, overviewRes] = await Promise.all([
          fetch(`${API_BASE_URL}/api/episodes`),
          fetch(`${API_BASE_URL}/api/overview`)
        ]);

        if (!episodesRes.ok || !overviewRes.ok) throw new Error("Failed to fetch core data.");

        const epData = await episodesRes.json();
        const ovData = await overviewRes.json();

        setAvailableEpisodes(epData.episodes);
        setOverview(ovData);
        
        // Robust episode selection
        if (epData.episodes.length > 0) {
          setSelectedEpisode(epData.episodes[epData.episodes.length - 1]);
        }
      } catch (err) {
        console.error("Failed to load initial data", err);
      }
    };
    fetchData();
  }, []);


  const runInvestigation = async (episodeToRun: string = selectedEpisode) => {
    setLoading(true); setError(null); setReport(null); setChartData(null);
    setSelectedEpisode(episodeToRun);
    setActiveTab('investigate');
    
    try {
      const response = await fetch(`${API_BASE_URL}/api/investigate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ episode_id: episodeToRun }),
      });
      if (!response.ok) throw new Error(`Investigation failed: ${response.statusText}`);
      const data = await response.json();
      setReport(data.report); setChartData(data.chartData);
    } catch (err) {
      if (err instanceof Error) setError(err.message);
      else setError("An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  };

  const alertCount = overview?.alerts.length || 0;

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
                  <p className="text-sm text-red-400 mb-1">Critical Anomalies</p>
                  <p className="text-3xl font-bold text-red-500">{overview ? overview.criticalAnomalies : 0}</p>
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

            <div>
              <h3 className="text-xl font-semibold mb-4 border-b border-gray-800 pb-2">Active Intelligence Alerts</h3>
              <div className="space-y-4">
                {!overview ? (
                   <p className="text-gray-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin"/> Scanning catalog...</p>
                ) : overview.alerts.length === 0 ? (
                   <p className="text-green-500 flex items-center gap-2"><CheckCircle2 className="w-4 h-4"/> Catalog is healthy. No anomalies detected.</p>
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
                            <h4 className="text-lg font-bold">Episode {alert.episode.replace('E', '')} • Scene {alert.scene.split('_')[1]}</h4>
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
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                <div className="lg:col-span-7">
                  <div className="bg-[#141417] border border-gray-800 rounded-xl p-6 shadow-2xl">
                    <h3 className="text-lg font-semibold text-gray-200 mb-6 flex items-center gap-2">
                      <BarChart3 className="w-5 h-5 text-red-400" />
                      Scene Retention Analysis ({selectedEpisode})
                    </h3>
                    <div className="h-[400px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                          <defs>
                            <linearGradient id="colorRetention" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor={selectedEpisode === 'E05' ? "#10b981" : "#ef4444"} stopOpacity={0.3}/>
                              <stop offset="95%" stopColor={selectedEpisode === 'E05' ? "#10b981" : "#ef4444"} stopOpacity={0}/>
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="#374151" vertical={false} />
                          <XAxis dataKey="scene" stroke="#9ca3af" fontSize={12} tickLine={false} axisLine={false} />
                          <YAxis stroke="#9ca3af" fontSize={12} tickLine={false} axisLine={false} domain={[0, 360]} />
                          <Tooltip contentStyle={{ backgroundColor: '#111827', borderColor: '#374151', borderRadius: '8px' }} itemStyle={{ color: '#fff' }}/>
                          <Area type="monotone" dataKey="retention" name="Avg Watch Time (sec)" stroke={selectedEpisode === 'E05' ? "#10b981" : "#ef4444"} strokeWidth={3} fillOpacity={1} fill="url(#colorRetention)" />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-5">
                  <div className="bg-[#141417] border border-gray-800 rounded-xl p-6 shadow-2xl h-full flex flex-col">
                    <h3 className="text-lg font-semibold text-white border-b border-gray-800 pb-4 mb-4 flex items-center gap-2">
                      <Bot className="w-5 h-5 text-red-500" />
                      Director's Intelligence Log
                    </h3>
                    <div className="prose prose-invert prose-red max-w-none text-sm text-gray-300 leading-relaxed overflow-y-auto">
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
                          <h4 className="text-lg font-bold">Episode {alert.episode.replace('E', '')} • Scene {alert.scene.split('_')[1]}</h4>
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
                    <p className="font-medium text-white">ClickHouse Cloud Analytics</p>
                    <p className="text-sm text-gray-500">Host: Connected via MCP Toolset</p>
                  </div>
                  <span className="flex items-center gap-1 text-green-500 bg-green-500/10 px-3 py-1 rounded-full text-sm font-medium">
                    <ShieldCheck className="w-4 h-4"/> Live
                  </span>
                </div>
              </div>

              <div className="bg-[#141417] border border-gray-800 p-6 rounded-xl space-y-4">
                <h3 className="text-lg font-semibold flex items-center gap-2"><SlidersHorizontal className="w-5 h-5 text-purple-400"/> Agent Anomaly Thresholds</h3>
                <div className="space-y-4">
                  <div className="p-4 bg-gray-900/50 rounded-lg border border-gray-800 flex justify-between items-center">
                    <div>
                      <p className="font-medium text-white">Retention Drop Sensitivity</p>
                      <p className="text-sm text-gray-500">Triggers an alert if scene retention drops by this percentage sequentially.</p>
                    </div>
                    <span className="font-mono text-lg font-bold text-gray-300">35%</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

      </main>
    </div>
  );
}

export default App;