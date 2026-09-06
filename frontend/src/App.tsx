import { useState, useEffect } from 'react';
import { Activity, AlertTriangle, Search, Loader2, BarChart3, Bot, Tv } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

interface ChartDataPoint {
  scene: string;
  retention: number;
}

function App() {
  // Update your state declarations to this:
  const [loading, setLoading] = useState<boolean>(false);
  const [report, setReport] = useState<string | null>(null);
  const [chartData, setChartData] = useState<ChartDataPoint[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedEpisode, setSelectedEpisode] = useState<string>('E06');
  const [availableEpisodes, setAvailableEpisodes] = useState<string[]>([]);

  useEffect(() => {
    const fetchEpisodes = async () => {
      try {
        const res = await fetch('http://127.0.0.1:8000/api/episodes');
        const data = await res.json();
        setAvailableEpisodes(data.episodes);
        if (data.episodes.length > 0) {
          setSelectedEpisode(data.episodes[1] || data.episodes[0]); // Default to E06 if available
        }
      } catch (err) {
        console.error("Failed to load episodes from ClickHouse", err);
      }
    };
    fetchEpisodes();
  }, []);

  const runInvestigation = async () => {
    setLoading(true);
    setError(null);
    setReport(null);
    setChartData(null);
    
    try {
      const response = await fetch('http://127.0.0.1:8000/api/investigate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ episode_id: selectedEpisode }),
      });

      if (!response.ok) throw new Error(`Investigation failed: ${response.statusText}`);

      const data = await response.json();
      setReport(data.report);
      setChartData(data.chartData);
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("An unexpected error occurred.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100 p-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-8">
        
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between border-b border-gray-800 pb-6 gap-4">
          <div className="flex items-center gap-3">
            <Activity className="w-8 h-8 text-red-500" />
            <h1 className="text-3xl font-bold tracking-tight">
              CUTBACK <span className="text-gray-500 font-light">Control Room</span>
            </h1>
          </div>
          
          <div className="flex items-center gap-4 bg-gray-900 p-2 rounded-lg border border-gray-800">
            <div className="flex items-center gap-2 px-3 border-r border-gray-700">
              <Tv className="w-5 h-5 text-gray-400" />
              <select 
                value={selectedEpisode}
                onChange={(e) => setSelectedEpisode(e.target.value)}
                disabled={loading || availableEpisodes.length === 0}
                className="bg-transparent text-white font-medium focus:outline-none cursor-pointer disabled:opacity-50"
              >
                {availableEpisodes.map((ep) => (
                  <option key={ep} value={ep} className="bg-gray-900 text-white">
                    Episode {ep.replace('E', '')}
                  </option>
                ))}
              </select>
            </div>
            
            <button 
              onClick={runInvestigation}
              disabled={loading}
              className="bg-red-600 hover:bg-red-700 text-white font-medium py-2 px-4 rounded transition-colors flex items-center gap-2 disabled:opacity-50 shadow-lg shadow-red-900/20"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              {loading ? 'Analyzing...' : 'Run Diagnostics'}
            </button>
          </div>
        </header>

        {error && (
          <div className="bg-red-950/50 border border-red-900 text-red-200 p-4 rounded-lg flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <p>{error}</p>
          </div>
        )}

        {report && chartData && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
            
            <div className="lg:col-span-7 space-y-6">
              <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 shadow-xl">
                <h3 className="text-lg font-semibold text-gray-200 mb-6 flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-red-400" />
                  Scene Retention Analysis ({selectedEpisode})
                </h3>
                
                <div className="h-[400px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="colorRetention" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={selectedEpisode === 'E06' ? "#ef4444" : "#10b981"} stopOpacity={0.3}/>
                          <stop offset="95%" stopColor={selectedEpisode === 'E06' ? "#ef4444" : "#10b981"} stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#374151" vertical={false} />
                      <XAxis dataKey="scene" stroke="#9ca3af" fontSize={12} tickLine={false} axisLine={false} />
                      <YAxis stroke="#9ca3af" fontSize={12} tickLine={false} axisLine={false} domain={[0, 360]} />
                      <Tooltip 
                        contentStyle={{ backgroundColor: '#111827', borderColor: '#374151', borderRadius: '8px' }}
                        itemStyle={{ color: selectedEpisode === 'E06' ? '#ef4444' : '#10b981' }}
                      />
                      <Area 
                        type="monotone" 
                        dataKey="retention" 
                        name="Avg Watch Time (sec)"
                        stroke={selectedEpisode === 'E06' ? "#ef4444" : "#10b981"} 
                        strokeWidth={3}
                        fillOpacity={1} 
                        fill="url(#colorRetention)" 
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 shadow-xl h-full">
                <h3 className="text-lg font-semibold text-red-400 border-b border-gray-800 pb-4 mb-4 flex items-center gap-2">
                  <Bot className="w-5 h-5" />
                  CUTBACK Intelligence Report
                </h3>
                
                <div className="prose prose-invert prose-red max-w-none text-sm text-gray-300 leading-relaxed">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {report}
                  </ReactMarkdown>
                </div>
              </div>
            </div>

          </div>
        )}
      </div>
    </div>
  );
}

export default App;