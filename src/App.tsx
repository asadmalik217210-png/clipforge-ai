import { useEffect, useRef, useState } from 'react'
import {
  LayoutDashboard, Download, WandSparkles, Scissors, Captions, Music2, Sparkles,
  ArrowRightLeft, Boxes, Folder, Clock3, Upload, Settings, HelpCircle, Search,
  Menu, Moon, Sun, Bell, ChevronDown, FolderOpen, Film, Zap, ShieldCheck,
  User, Plus, MoreHorizontal, Play, X
} from 'lucide-react'
import './styles/app.css'

const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
const apiUrl = (path: string) => `${API_BASE}${path}`
import './styles/theme-responsive.css'

type Page = 'Dashboard' | 'URL Downloader' | 'AI Viral Shorts' | 'Video Editor' | 'Subtitle Studio' | 'Audio Studio' | 'Effects & Filters' | 'Bulk Processing' | 'Media Library' | 'My Projects' | 'Download History' | 'Export Manager' | 'Application Settings' | 'Storage Management' | 'Help & Support'

const workspace: [Page, typeof LayoutDashboard][] = [
  ['Dashboard', LayoutDashboard], ['URL Downloader', Download], ['AI Viral Shorts', WandSparkles],
  ['Video Editor', Scissors], ['Subtitle Studio', Captions],
]
const tools: [Page, typeof LayoutDashboard][] = [
  ['Audio Studio', Music2], ['Effects & Filters', Sparkles], ['Bulk Processing', Boxes],
]
const library: [Page, typeof LayoutDashboard][] = [
  ['Media Library', Folder], ['My Projects', FolderOpen], ['Download History', Clock3], ['Export Manager', Upload],
]
const settings: [Page, typeof LayoutDashboard][] = [
  ['Application Settings', Settings], ['Storage Management', ShieldCheck], ['Help & Support', HelpCircle],
]

function App() {
  const [page, setPage] = useState<Page>('Dashboard')
  const [collapsed, setCollapsed] = useState(false)
  const [light, setLight] = useState(false)
  const [toast, setToast] = useState('')
  const [url, setUrl] = useState('')
  const [urlInfo,setUrlInfo]=useState<any>(null)
  const [analyzingUrl,setAnalyzingUrl]=useState(false)
  const [quality, setQuality] = useState('1080')
  const [format, setFormat] = useState('MP4')
  const [job, setJob] = useState<any>(null)
  const [media, setMedia] = useState<any[]>([])
  const [shorts, setShorts] = useState<any[]>([])
  const [shortsUrl, setShortsUrl] = useState('')
  const [shortsDuration, setShortsDuration] = useState(30)
  const [shortsProgress, setShortsProgress] = useState<any>(null)
  const [mobileMenu, setMobileMenu] = useState(false)
  const [dashboardStats, setDashboardStats] = useState<any>(null)
  const [editorClip, setEditorClip] = useState<any>(null)
  const [projectName] = useState('Untitled Project')
  const [selectedClip, setSelectedClip] = useState<any>(null)
  const [timelineClips, setTimelineClips] = useState<any[]>([])
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => { document.documentElement.dataset.theme = light ? 'light' : 'dark' }, [light])
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 2600)
    return () => window.clearTimeout(timer)
  }, [toast])
  useEffect(() => {
    fetch(apiUrl('/api/media')).then(r=>r.json()).then(items=>setMedia(Array.isArray(items)?items:[])).catch(()=>{})
    fetch(apiUrl('/api/dashboard')).then(r=>r.json()).then(setDashboardStats).catch(()=>{})
  }, [])

  async function startDownload() {
    if (!url.trim()) { setToast('Paste a video URL first'); return }
    try {
      const res = await fetch(apiUrl('/api/downloads'), { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({url, quality, format}) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Download could not start')
      setJob(data); setToast('Download job created')
      const timer = window.setInterval(async () => {
        const jobs = await (await fetch(apiUrl('/api/jobs'))).json()
        const current = jobs.find((item:any) => item.id === data.id)
        if (current) {
          setJob(current)
          if (current.status === 'completed') {
            window.clearInterval(timer)
            setToast('Download completed — saving to Downloads')
            const link=document.createElement('a')
            link.href=apiUrl(`/api/download-file/${data.id}`)
            link.download=''
            document.body.appendChild(link); link.click(); link.remove()
          } else if (['failed','cancelled'].includes(current.status)) {
            window.clearInterval(timer)
          }
        }
      }, 1000)
    } catch (err:any) { setToast(err.message || 'Backend unavailable') }
  }

  async function analyzeUrl(){
    if(!url.trim()){setToast('Paste a video URL first');return}
    setAnalyzingUrl(true);setUrlInfo(null)
    try{
      const res=await fetch(apiUrl('/api/analyze'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url,quality,format})})
      const data=await res.json()
      if(!res.ok)throw new Error(data.detail||'URL analysis failed')
      setUrlInfo(data);setToast(`${data.platform} link is ready`)
    }catch(err:any){setToast(err.message||'URL analysis failed')}
    finally{setAnalyzingUrl(false)}
  }

  async function uploadFile(file?: File) {
    if (!file) return
    const form = new FormData(); form.append('file', file)
    const res = await fetch(apiUrl('/api/media/upload'), {method:'POST', body:form})
    const data = await res.json()
    if (!res.ok) { setToast(data.detail || 'Upload failed'); return }
    setMedia(items => [data, ...items]); setToast(`${file.name} uploaded`)
  }

  async function generateShorts() {
    if (!media[0]) { setToast('Upload a video first'); fileInput.current?.click(); return }
    setToast('Generating shorts…')
    const res = await fetch(apiUrl('/api/shorts'), {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({source:media[0].path,duration:30,aspect:'9:16'})})
    const data = await res.json()
    if (!res.ok) { setToast(data.detail || 'Short generation failed'); return }
    setShorts(data.clips.map((clip:any)=>({...clip,url:apiUrl(clip.url)}))); setToast(`${data.count} short clips generated`)
  }

  async function generateShortsFromUrl() {
    if (!shortsUrl.trim()) { setToast('Paste a long video URL first'); return }
    setToast('Downloading video and creating clips…')
    try {
      const res=await fetch(apiUrl('/api/shorts/from-url'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:shortsUrl,duration:shortsDuration,aspect:'9:16'})})
      const data=await res.json(); if(!res.ok) throw new Error(data.detail||'Could not start shorts generation')
      setShortsProgress(data)
      const timer=window.setInterval(async()=>{
        const status=await (await fetch(apiUrl(`/api/shorts/status/${data.id}`))).json()
        setShortsProgress(status)
        if(status.status==='completed') { window.clearInterval(timer); setShorts(status.clips.map((clip:any)=>({...clip,url:apiUrl(clip.url)}))); setToast(`${status.clips.length} short clips ready`) }
        else if(status.status==='failed') { window.clearInterval(timer); setToast(status.error||'Shorts generation failed') }
      },1500)
    } catch(err:any){setToast(err.message||'Could not generate shorts')}
  }

  async function saveProject(){
    const timeline={projectName,clips:timelineClips,editorClip}
    const res=await fetch(apiUrl('/api/projects'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:projectName,timeline})})
    if(res.ok)setToast('Project saved');else setToast('Project save failed')
  }

  function splitTimelineClip(){
    if(!timelineClips.length){setToast('Select or add a clip to split');return}
    setTimelineClips(items=>items.map((clip,i)=>i===0?{...clip,duration:Math.max(1,(clip.duration||30)/2)}:clip))
    if(selectedClip) setSelectedClip({...selectedClip,duration:Math.max(1,(selectedClip.duration||30)/2)})
    setToast('Clip split')
  }

  function rippleDelete(){
    if(!timelineClips.length){setToast('No timeline clip to delete');return}
    setTimelineClips(items=>items.slice(1));setSelectedClip(null);setToast('Ripple delete applied')
  }

  function loadClipToTimeline(clip:any){
    setEditorClip(clip);setSelectedClip(clip)
    setTimelineClips(items=>[...items,{id:Date.now(),name:clip.name||`Clip ${items.length+1}`,url:clip.url,duration:30,start:items.length*30}])
  }

  function NavGroup({ title, items }: {title:string, items:[Page, typeof LayoutDashboard][]}) {
    return <div className="nav-group"><div className="nav-title">{title}</div>{items.map(([label, Icon]) => (
      <button key={label} className={`nav-item ${page === label ? 'active' : ''}`} onClick={() => { setPage(label); setMobileMenu(false) }} title={collapsed ? label : undefined}>
        <Icon size={18}/><span>{label}</span>
      </button>
    ))}</div>
  }

  const quick = (label: string, icon: React.ReactNode, target: Page, className: string) => (
    <button className={`quick-card ${className}`} onClick={() => setPage(target)}>
      <div className="quick-icon">{icon}</div><div><h3>{label}</h3><p>{label === 'Download Video' ? 'Download videos from supported platforms' : label === 'Create Shorts' ? 'Turn long videos into engaging clip ideas' : 'Edit videos with professional tools'}</p></div>
      <span className="quick-link">{label === 'Download Video' ? 'URL Downloader' : label === 'Create Shorts' ? 'Generate Shorts' : 'Open Editor'} <ArrowRightLeft size={14}/></span>
    </button>
  )

  return <div className="app-shell">
    <input ref={fileInput} style={{display:'none'}} type="file" accept="video/*,audio/*,.srt,.vtt" onChange={e=>uploadFile(e.target.files?.[0])}/>
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileMenu ? 'open-mobile' : ''}`}>
      <div className="brand"><div className="brand-mark"><Play fill="currentColor" size={18}/></div>{!collapsed && <div><strong>CLIPFORGE AI</strong><small>Download. Create. Edit. Go Viral.</small></div>}</div>
      <nav><NavGroup title="WORKSPACE" items={workspace}/><NavGroup title="TOOLS" items={tools}/><NavGroup title="LIBRARY" items={library}/><NavGroup title="SETTINGS" items={settings}/></nav>
      <div className="pro-card"><div className="crown">◆</div>{!collapsed && <><strong>Pro Version</strong><small>Unlock more features</small><button onClick={() => setToast('Upgrade options opened')}>Upgrade Now <ArrowRightLeft size={14}/></button></>}</div>
    </aside>

    <main className="main">
      <header className="topbar"><button className="icon-btn" onClick={() => {if(window.innerWidth<=760)setMobileMenu(v=>!v);else setCollapsed(v=>!v)}}><Menu size={20}/></button>
        <div className="search"><Search size={17}/><input placeholder="Search projects, videos, tools…"/><kbd>Ctrl + K</kbd></div>
        <div className="top-actions"><button className="workspace-select">Creative Workspace <ChevronDown size={14}/></button><button className="icon-btn notification"><Bell size={18}/><i/></button><button className="icon-btn" onClick={() => setLight(v => !v)}>{light ? <Moon size={18}/> : <Sun size={18}/>}</button><div className="avatar"><User size={17}/></div></div>
      </header>

      <div className="content">
        {page === 'Dashboard' && <>
          <section className="welcome"><div><h1>Welcome back, <em>Creator!</em></h1><p>Create, edit and transform your videos with CLIPFORGE AI.</p></div><button className="new-project" onClick={() => setPage('My Projects')}><Plus size={16}/> New Project</button></section>
          <section className="quick-grid">
            {quick('Download Video', <Download size={26}/>, 'URL Downloader', 'purple')}
            {quick('Create Shorts', <WandSparkles size={26}/>, 'AI Viral Shorts', 'cyan')}
            {quick('Open Video Editor', <Scissors size={26}/>, 'Video Editor', 'violet')}
          </section>
          <section className="stats-grid">
            {[['Total Projects',dashboardStats?.projects ?? 0,Folder],['Videos Downloaded',dashboardStats?.downloads ?? 0,Download],['Processing Jobs',dashboardStats?.jobs ?? 0,Zap],['Active Jobs',dashboardStats?.active ?? 0,Upload]].map(([label,value,Icon]) => <div className="stat-card" key={label as string}><div className="stat-icon"><Icon size={21}/></div><div><span>{label as string}</span><strong>{String(value)}</strong></div></div>)}
          </section>
          <section className="dashboard-grid"><div className="panel"><div className="panel-head"><h2><Film size={18}/> Recent Projects</h2><button onClick={() => setPage('My Projects')}>View All <ArrowRightLeft size={13}/></button></div><div className="project-grid">
            {[
              ['Nature Beauty','1080p · 2 days ago','#1c7bd7'],['City Vibes','1080p · 3 days ago','#d72c73'],['Cute Cat Video','720p · 4 days ago','#c49b70'],['Ocean Sunset','1080p · 5 days ago','#e09b60']
            ].map((p,i)=><div className="project-card" key={p[0]}><div className="project-thumb" style={{background:`linear-gradient(135deg, ${p[2]}55, #111827), radial-gradient(circle at 70% 30%, ${p[2]}, transparent 35%)`}}><span><Play size={12} fill="currentColor"/> 0:{24+i*12}</span></div><strong>{p[0]}</strong><small>{p[1]}</small><button onClick={() => setPage('Video Editor')}>Open Project</button><button className="more"><MoreHorizontal size={15}/></button></div>)}
          </div></div>
            <div className="panel activity"><div className="panel-head"><h2><Zap size={18}/> Recent Activity</h2><button>View All <ArrowRightLeft size={13}/></button></div>
              {[['Video download completed','Nature Documentary.mp4','2 min ago','check'],['New project created','My Project 24','5 min ago','plus'],['AI shorts generated','Epic Moments (5 clips)','10 min ago','zap'],['Video export completed','Final Video.mp4','15 min ago','upload']].map((a,i)=><div className="activity-row" key={a[1]}><div className={`activity-dot dot-${i}`}>{a[3]==='check'?'✓':a[3]==='plus'?'+':'!'}</div><div><strong>{a[0]}</strong><small>{a[1]}</small></div><time>{a[2]}</time></div>)}
            </div></section>
        </>}

        {page === 'URL Downloader' && <section className="feature-page"><div className="feature-title"><div><h1>URL Downloader</h1><p>Public videos and reels from supported platforms.</p></div></div><div className="downloader-card"><div className="supported-platforms"><span>YouTube</span><span>Facebook</span><span>Instagram</span><span>TikTok</span><span>Vimeo</span><span>X / Twitter</span><span>LinkedIn</span></div><label>Video or Reel URL</label><div className="url-row"><input value={url} onChange={e=>{setUrl(e.target.value);setUrlInfo(null)}} placeholder="Paste a Facebook video, Instagram Reel, or supported URL"/><button className="analyze-button" onClick={analyzeUrl} disabled={analyzingUrl}>{analyzingUrl?'Checking…':'Analyze'}</button><button onClick={startDownload}><Download size={16}/> Download</button></div>{urlInfo && <div className="url-preview">{urlInfo.thumbnail && <img src={urlInfo.thumbnail} alt="Video thumbnail"/>}<div><strong>{urlInfo.title||'Video link ready'}</strong><small>{urlInfo.platform}{urlInfo.uploader?` · ${urlInfo.uploader}`:''}{urlInfo.duration?` · ${Math.floor(urlInfo.duration/60)}:${String(Math.floor(urlInfo.duration%60)).padStart(2,'0')}`:''}</small></div></div>}<div className="platform-note">Facebook and Instagram: public, accessible posts/reels only. Login-required, private, restricted, and DRM-protected media cannot be downloaded.</div><div className="options"><label>Quality<select value={quality} onChange={e=>setQuality(e.target.value)}><option>360</option><option>480</option><option>720</option><option>1080</option><option>1440</option><option>4K</option></select></label><label>Format<select value={format} onChange={e=>setFormat(e.target.value)}><option>MP4</option><option>MP3</option></select></label></div>{job && <div className="job-card"><div><strong>{job.status === 'completed' ? 'Download completed' : job.status === 'failed' ? 'Download failed' : 'Download in progress'}</strong><small>{job.error || job.url}</small></div><div className="progress"><i style={{width:`${job.progress || 0}%`}}/></div><span>{Math.round(job.progress || 0)}%</span>{job.output_path && <a href={apiUrl(`/api/download-file/${job.id}`)} download>Download file</a>}</div>}</div></section>}

        {page === 'Video Editor' && <section className="editor-page"><div className="editor-top"><button onClick={() => setPage('Dashboard')}>← Projects</button><strong>{projectName}</strong><div><button><Play size={15}/></button><button onClick={saveProject}>Save</button><button className="export" onClick={()=>setToast('Export queued')}>Export</button></div></div><div className="editor-body"><aside className="editor-tools">{['Media','Audio','Text','Effects','Transitions','Captions'].map((x,i)=><button className={i===0?'selected':''} key={x}>{i===0?<Folder size={17}/>:i===1?<Music2 size={17}/>:i===2?<Captions size={17}/>:<Sparkles size={17}/>}<span>{x}</span></button>)}</aside><div className="canvas-area"><div className="monitor"><div className="monitor-screen"><div className="monitor-landscape">{editorClip?<video src={editorClip.url} controls/>:<Play fill="currentColor" size={34}/>}</div></div><div className="monitor-controls"><button><Play size={15}/></button><span>00:00:00:00</span><button>Fullscreen</button></div></div></div><aside className="inspector"><h3>Transform</h3>{['Position X','Position Y','Scale','Rotation','Opacity'].map((x,i)=><label key={x}>{x}<input type={i<4?'number':'range'} defaultValue={[0,0,100,0,100][i]} /></label>)}</aside></div><div className="timeline"><div className="timeline-toolbar"><strong>Timeline</strong><button onClick={splitTimelineClip}>Split</button><button onClick={rippleDelete}>Ripple Delete</button></div><div className="tracks"><div className="track"><label><span>V1</span> Video</label><div className="track-line"><div className="clip video-clip">Main Video</div></div></div><div className="track"><label><span>A1</span> Audio</label><div className="track-line"><div className="clip audio-clip"><i/><i/><i/><i/><i/><i/><i/></div></div></div><div className="track"><label><span>T1</span> Text</label><div className="track-line"><div className="clip text-clip">Title</div></div></div></div></div></section>}

        {page !== 'Dashboard' && page !== 'URL Downloader' && page !== 'Video Editor' && <section className="feature-page"><div className="feature-title"><div><h1>{page}</h1><p>{page === 'AI Viral Shorts' ? 'Find promising moments and export vertical clips.' : `Professional ${page.toLowerCase()} tools.`}</p></div>{page === 'AI Viral Shorts' && <button className="primary-action" onClick={()=>setToast('Analysis queued')}><WandSparkles size={16}/> Analyze Video</button>}{page === 'My Projects' && <button className="primary-action" onClick={()=>setToast('New project created')}><Plus size={16}/> New Project</button>}</div>
          {page === 'AI Viral Shorts' ? <><div className="url-shorts-card"><div className="url-shorts-row"><input value={shortsUrl} onChange={e=>setShortsUrl(e.target.value)} placeholder="Paste long YouTube or supported video URL"/><select value={shortsDuration} onChange={e=>setShortsDuration(Number(e.target.value))}><option value={15}>15 seconds</option><option value={30}>30 seconds</option><option value={45}>45 seconds</option><option value={60}>60 seconds</option></select><button onClick={generateShortsFromUrl}><WandSparkles size={16}/> Create Shorts</button></div>{shortsProgress && <div className="job-card"><div><strong>{shortsProgress.status==='completed'?'Shorts ready':shortsProgress.status==='failed'?'Generation failed':'Generating shorts…'}</strong><small>{shortsProgress.error||shortsUrl}</small></div><div className="progress"><i style={{width:`${shortsProgress.progress||0}%`}}/></div><span>{Math.round(shortsProgress.progress||0)}%</span></div>}</div><div className="upload-zone" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault(); uploadFile(e.dataTransfer.files?.[0])}}><WandSparkles size={32}/><strong>Or upload a local video</strong><span>Drop or choose a local file</span><button onClick={()=>fileInput.current?.click()}>Choose Video</button><button className="primary-action" onClick={generateShorts}>Generate 30-second Shorts</button></div>{media[0] && <div className="media-strip"><video src={apiUrl(`/files/${media[0].path.replace('\\','/').split('data/')[1]}`)} controls/><div><strong>{media[0].name}</strong><small>{Math.round(media[0].size_bytes/1024/1024)} MB</small></div></div>}{shorts.length>0 && <div className="shorts-grid">{shorts.map((clip,i)=><div className="short-card" key={i}><video src={clip.url} controls/><strong>Short {i+1}</strong><button onClick={()=>{setEditorClip(clip);loadClipToTimeline(clip);setPage('Video Editor');setToast('Clip loaded in editor')}}>Edit in Editor</button><a href={clip.url} download>Download</a></div>)}</div>}</> : <div className="empty-panel"><div className="empty-icon"><Film size={30}/></div><h2>{page}</h2><p>This workspace is ready for real processing operations.</p><button className="primary-action" onClick={()=>setToast(`${page} action ready`)}>Get Started</button></div>}
        </section>}
      </div>
    </main>
    {toast && <div className="toast"><ShieldCheck size={16}/>{toast}<button onClick={()=>setToast('')}><X size={14}/></button></div>}
  </div>
}

export default App
