import os, json, asyncio, subprocess, shutil
from pathlib import Path
from urllib.parse import urlparse
from concurrent.futures import ThreadPoolExecutor
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
import yt_dlp

from .database import engine, Base, SessionLocal
from .models import Job, Project, Media

Base.metadata.create_all(bind=engine)
DATA = Path("data"); DOWNLOADS = DATA / "downloads"; EXPORTS = DATA / "exports"
for p in (DOWNLOADS, EXPORTS): p.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="CLIPFORGE AI", version="1.0")
allowed_origins=[origin.strip() for origin in os.getenv("CORS_ORIGINS", "*").split(",") if origin.strip()]
app.add_middleware(CORSMiddleware, allow_origins=allowed_origins, allow_methods=["*"], allow_headers=["*"])
app.mount("/files", StaticFiles(directory=str(DATA), html=False), name="files")
executor = ThreadPoolExecutor(max_workers=2)
FFMPEG = shutil.which("ffmpeg")
if not FFMPEG:
    local=Path(os.environ.get("LOCALAPPDATA", ""))
    candidates=list(local.glob(r"Microsoft\WinGet\Packages\Gyan.FFmpeg*\**\ffmpeg.exe"))
    if candidates: FFMPEG=str(candidates[0])

class DownloadRequest(BaseModel):
    url: str
    quality: str = "1080"
    format: str = "MP4"

PLATFORM_HOSTS = {
    "YouTube": ("youtube.com", "youtu.be", "youtube-nocookie.com"),
    "Facebook": ("facebook.com", "fb.watch", "fb.com"),
    "Instagram": ("instagram.com", "instagr.am"),
    "TikTok": ("tiktok.com", "vm.tiktok.com", "vt.tiktok.com"),
    "Vimeo": ("vimeo.com",),
    "X / Twitter": ("x.com", "twitter.com", "t.co"),
    "LinkedIn": ("linkedin.com",),
}

def detect_platform(url: str) -> str:
    parsed=urlparse(url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(400, "Enter a valid http or https video URL")
    host=parsed.hostname.lower().removeprefix("www.")
    for platform, domains in PLATFORM_HOSTS.items():
        if any(host == domain or host.endswith("." + domain) for domain in domains):
            return platform
    raise HTTPException(400, "Supported URL platforms: YouTube, Facebook, Instagram, TikTok, Vimeo, X/Twitter, and LinkedIn")

@app.get("/api/health")
def health(): return {"status":"ok", "service":"CLIPFORGE AI"}

@app.get("/api/dashboard")
def dashboard():
    db=SessionLocal()
    try:
        return {"projects":db.query(Project).count(), "jobs":db.query(Job).count(), "downloads":db.query(Job).filter(Job.kind=="download").count(), "active":db.query(Job).filter(Job.status.in_(["queued","running"])).count(), "storage_bytes":sum(p.stat().st_size for p in DATA.rglob('*') if p.is_file())}
    finally: db.close()

@app.post("/api/analyze")
def analyze(payload: DownloadRequest):
    try:
        requested_platform=detect_platform(payload.url)
        with yt_dlp.YoutubeDL({"quiet":True, "skip_download":True, "noplaylist":True}) as ydl:
            info=ydl.extract_info(payload.url, download=False)
        formats=[]
        for f in info.get("formats",[]):
            if f.get("height"):
                h=f["height"]
                if h not in [x["height"] for x in formats]: formats.append({"height":h, "format_id":f.get("format_id"), "ext":f.get("ext")})
        return {"title":info.get("title"), "thumbnail":info.get("thumbnail"), "duration":info.get("duration"), "uploader":info.get("uploader"), "platform":requested_platform, "extractor":info.get("extractor_key"), "formats":sorted(formats,key=lambda x:x["height"])}
    except HTTPException: raise
    except Exception as exc:
        message=str(exc)
        if requested_platform in ("Instagram", "Facebook"):
            message += " Public posts/reels/videos only; login-required, private, age-restricted, or DRM-protected media cannot be accessed."
        raise HTTPException(400, f"Could not analyze {requested_platform} URL: {message}")

def run_download(job_id:int, url:str, quality:str, fmt:str):
    db=SessionLocal()
    platform="video platform"
    try:
        platform=detect_platform(url)
        job=db.query(Job).get(job_id); job.status="running"; db.commit()
        def hook(d):
            if d.get("status")=="downloading" and d.get("downloaded_bytes"):
                total=d.get("total_bytes") or d.get("total_bytes_estimate")
                job.progress=round(d["downloaded_bytes"]*100/total,2) if total else 0
                db.commit()
        out=str(DOWNLOADS / "%(title).80s-%(id)s.%(ext)s")
        opts={"outtmpl":out,"noplaylist":True,"progress_hooks":[hook],"continuedl":True,"ffmpeg_location":FFMPEG,"socket_timeout":30,"retries":3,"fragment_retries":3}
        if fmt.upper()=="MP3":
            opts.update({"format":"bestaudio/best","postprocessors":[{"key":"FFmpegExtractAudio","preferredcodec":"mp3","preferredquality":"192"}]})
        else:
            height=None if quality=="4K" else quality
            opts["format"]=("bv*+ba/b" if height is None else "bv*[height<=%s]+ba/b[height<=%s]/bv*+ba/best"%(height,height))
            opts["merge_output_format"]="mp4"
        with yt_dlp.YoutubeDL(opts) as ydl:
            info=ydl.extract_info(url, download=True)
            candidates=[]
            if info.get("filepath"): candidates.append(Path(info["filepath"]))
            candidates.extend(Path(item["filepath"]) for item in info.get("requested_downloads",[]) if item.get("filepath"))
            prepared=Path(ydl.prepare_filename(info)); candidates.extend((prepared,prepared.with_suffix(".mp4"),prepared.with_suffix(".mkv")))
            existing=next((path for path in candidates if path.exists() and path.is_file()),None)
            if existing is None:
                matches=list(DOWNLOADS.glob(f"*{info.get('id','')}*"))
                existing=next((path for path in matches if path.is_file() and not path.name.endswith((".part",".ytdl"))),None)
            if existing is None: raise FileNotFoundError(f"{platform} download finished but output file could not be located")
            job.output_path=str(existing)
        job.status="completed"; job.progress=100
        db.commit()
    except Exception as exc:
        job.status="failed"; job.error=str(exc)
        if platform in ("Facebook", "Instagram"):
            job.error += " Only public, accessible posts/reels can be downloaded; login-required or private media is not supported."
        db.commit()
    finally: db.close()

@app.post("/api/downloads")
def create_download(payload: DownloadRequest):
    detect_platform(payload.url)
    db=SessionLocal()
    try:
        job=Job(kind="download",url=payload.url,status="queued"); db.add(job); db.commit(); db.refresh(job)
        executor.submit(run_download,job.id,payload.url,payload.quality,payload.format)
        return {"id":job.id,"url":job.url,"status":job.status,"progress":job.progress}
    finally: db.close()

@app.get("/api/jobs")
def jobs():
    db=SessionLocal()
    try:
        return [{"id":j.id,"kind":j.kind,"status":j.status,"progress":j.progress,"url":j.url,"output_path":j.output_path,"error":j.error} for j in db.query(Job).order_by(Job.id.desc()).all()]
    finally: db.close()

@app.post("/api/jobs/{job_id}/cancel")
def cancel_job(job_id:int):
    db=SessionLocal(); job=db.query(Job).get(job_id)
    if not job: db.close(); raise HTTPException(404,"Job not found")
    if job.status in ("queued","running"):
        job.status="cancelled"; db.commit()
    db.close(); return {"id":job_id,"status":"cancelled"}

@app.post("/api/projects")
def save_project(data:dict):
    db=SessionLocal(); project=Project(name=data.get("name","Untitled Project"),timeline=json.dumps(data.get("timeline",{}))); db.add(project); db.commit(); db.refresh(project); db.close()
    return {"id":project.id,"name":project.name}

@app.get("/api/projects")
def list_projects():
    db=SessionLocal()
    result=[{"id":p.id,"name":p.name,"timeline":json.loads(p.timeline),"created_at":p.created_at.isoformat()} for p in db.query(Project).order_by(Project.id.desc()).all()]; db.close(); return result

@app.post("/api/media/upload")
async def upload_media(file:UploadFile=File(...)):
    target=DATA/"media"/file.filename; target.parent.mkdir(parents=True,exist_ok=True)
    content=await file.read(); target.write_bytes(content)
    db=SessionLocal(); media=Media(name=file.filename,path=str(target),media_type=file.content_type or "application/octet-stream",size_bytes=len(content)); db.add(media); db.commit(); db.refresh(media); db.close()
    return {"id":media.id,"name":media.name,"path":str(target)}

@app.get("/api/media")
def media():
    db=SessionLocal(); result=[{"id":m.id,"name":m.name,"path":m.path,"media_type":m.media_type,"size_bytes":m.size_bytes} for m in db.query(Media).all()]; db.close(); return result

@app.post("/api/export")
def export(data:dict):
    source=data.get("source")
    if not source or not Path(source).exists(): raise HTTPException(400,"Source media file not found")
    job_id=None; db=SessionLocal(); job=Job(kind="export",status="queued",url=source); db.add(job); db.commit(); db.refresh(job); job_id=job.id; db.close()
    def worker():
        db=SessionLocal(); j=db.query(Job).get(job_id); j.status="running"; db.commit()
        try:
            out=EXPORTS/f"clipforge-{job_id}.mp4"
            subprocess.run([FFMPEG or "ffmpeg","-y","-i",source,"-vf","scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2","-c:v","libx264","-crf","23","-preset","medium","-c:a","aac","-b:a","192k",str(out)],check=True,capture_output=True)
            j.status="completed"; j.progress=100; j.output_path=str(out)
        except Exception as exc: j.status="failed"; j.error=str(exc)
        db.commit(); db.close()
    executor.submit(worker)
    return {"id":job_id,"status":"queued"}

class TrimRequest(BaseModel):
    source: str
    start: float = 0
    duration: float = 30
    aspect: str = "9:16"

@app.post("/api/shorts")
def create_shorts(data:dict):
    source=data.get("source")
    duration=float(data.get("duration",30))
    aspect=data.get("aspect","9:16")
    if not source or not Path(source).exists(): raise HTTPException(400,"Local source video not found")
    ffmpeg=FFMPEG
    probe=subprocess.run([ffmpeg,"-i",source,"-hide_banner"],capture_output=True,text=True)
    import re
    match=re.search(r"Duration: (\d+):(\d+):(\d+(?:\.\d+)?)",probe.stderr)
    total=0
    if match: total=int(match.group(1))*3600+int(match.group(2))*60+float(match.group(3))
    count=min(10,max(1,int(total//duration)))
    clips=[]
    size="1080:1920" if aspect=="9:16" else ("1080:1080" if aspect=="1:1" else "1920:1080")
    for i in range(count):
        start=i*duration
        out=EXPORTS/f"short-{i+1}-{Path(source).stem}.mp4"
        result=subprocess.run([ffmpeg,"-y","-i",source,"-ss",str(start),"-t",str(duration),"-vf",f"scale={size}:force_original_aspect_ratio=increase,crop={size}","-c:v","libx264","-preset","veryfast","-crf","23","-c:a","aac","-b:a","128k",str(out)],capture_output=True,text=True)
        if result.returncode==0:
            clips.append({"start":start,"end":min(start+duration,total),"path":str(out),"url":f"/files/exports/{out.name}","duration":duration})
    db=SessionLocal(); job=Job(kind="shorts",status="completed",progress=100,url=source,output_path=";".join(c["path"] for c in clips)); db.add(job); db.commit(); db.close()
    return {"clips":clips,"count":len(clips),"total_duration":total}

@app.post("/api/trim")
def trim(data:dict):
    source=data.get("source"); start=float(data.get("start",0)); duration=float(data.get("duration",30)); aspect=data.get("aspect","16:9")
    if not source or not Path(source).exists(): raise HTTPException(400,"Source not found")
    ffmpeg=FFMPEG
    size={"9:16":"1080:1920","1:1":"1080:1080","16:9":"1920:1080"}.get(aspect,"1920:1080")
    out=EXPORTS/f"trim-{int(start)}-{int(duration)}-{Path(source).stem}.mp4"
    result=subprocess.run([ffmpeg,"-y","-i",source,"-ss",str(start),"-t",str(duration),"-vf",f"scale={size}:force_original_aspect_ratio=increase,crop={size}","-c:v","libx264","-preset","veryfast","-crf","23","-c:a","aac",str(out)],capture_output=True,text=True)
    if result.returncode: raise HTTPException(500,result.stderr[-1000:])
    return {"path":str(out),"url":f"/files/exports/{out.name}"}

@app.get("/api/download-file/{job_id}")
def download_file(job_id:int):
    db=SessionLocal(); job=db.query(Job).get(job_id); db.close()
    if not job or not job.output_path: raise HTTPException(404,"Downloaded file not found")
    path=Path(job.output_path)
    if not path.exists(): raise HTTPException(404,"Downloaded file not found")
    return FileResponse(path,media_type="application/octet-stream",filename=path.name,content_disposition_type="attachment")

class ShortsUrlRequest(BaseModel):
    url: str
    duration: float = 30
    aspect: str = "9:16"

@app.post("/api/shorts/from-url")
def create_shorts_from_url(payload: ShortsUrlRequest):
    db=SessionLocal(); job=Job(kind="shorts",status="running",progress=5,url=payload.url); db.add(job); db.commit(); db.refresh(job); db.close()
    def worker():
        db=SessionLocal(); j=db.query(Job).get(job.id); j.status="running"; db.commit()
        try:
            out=str(DOWNLOADS/"%(title).80s-%(id)s.%(ext)s")
            opts={"outtmpl":out,"noplaylist":True,"ffmpeg_location":FFMPEG,"format":"bv*+ba/b","merge_output_format":"mp4","quiet":True,"socket_timeout":30,"retries":2,"fragment_retries":2,"continuedl":True}
            def download_progress(d):
                if d.get("status")=="downloading":
                    total=d.get("total_bytes") or d.get("total_bytes_estimate")
                    if total:
                        j.progress=5+round(d.get("downloaded_bytes",0)*45/total); db.commit()
            opts["progress_hooks"]=[download_progress]
            with yt_dlp.YoutubeDL(opts) as ydl:
                info=ydl.extract_info(payload.url,download=True)
                source=Path(ydl.prepare_filename(info)).resolve()
                if source.suffix.lower()!=".mp4":
                    mp4=source.with_suffix(".mp4")
                    if mp4.exists(): source=mp4
            j.progress=50; db.commit()
            ffprobe=subprocess.run([FFMPEG,"-i",str(source),"-hide_banner"],capture_output=True,text=True)
            import re
            match=re.search(r"Duration: (\d+):(\d+):(\d+(?:\.\d+)?)",ffprobe.stderr)
            total=float(match.group(1))*3600+float(match.group(2))*60+float(match.group(3)) if match else 0
            count=min(10,max(1,int(total/payload.duration)))
            size="1080:1920" if payload.aspect=="9:16" else ("1080:1080" if payload.aspect=="1:1" else "1920:1080")
            clips=[]
            for i in range(count):
                start=i*payload.duration
                clip=EXPORTS/f"short-{i+1}-{source.stem}.mp4"
                result=subprocess.run([FFMPEG,"-y","-i",str(source),"-ss",str(start),"-t",str(payload.duration),"-vf",f"scale={size}:force_original_aspect_ratio=increase,crop={size}","-c:v","libx264","-preset","veryfast","-crf","23","-c:a","aac","-b:a","128k",str(clip)],capture_output=True,text=True)
                if result.returncode==0:
                    clips.append({"start":start,"end":min(start+payload.duration,total),"path":str(clip),"url":f"/files/exports/{clip.name}","duration":payload.duration})
                j.progress=50+round((i+1)/count*50)
                db.commit()
            j.status="completed"; j.progress=100; j.output_path=";".join(c["path"] for c in clips); db.commit()
            db.close(); return clips
        except Exception as exc:
            j.status="failed"; j.error=str(exc); j.progress=0; db.commit(); db.close()
    executor.submit(worker)
    return {"id":job.id,"status":"queued","progress":5}

@app.get("/api/shorts/status/{job_id}")
def shorts_status(job_id:int):
    db=SessionLocal(); job=db.query(Job).get(job_id); db.close()
    if not job: raise HTTPException(404,"Shorts job not found")
    clips=[]
    if job.output_path:
        for i,path_text in enumerate(job.output_path.split(";"),1):
            path=Path(path_text)
            if path.exists(): clips.append({"index":i,"path":str(path),"url":f"/files/exports/{path.name}","name":path.name})
    return {"id":job.id,"status":job.status,"progress":job.progress,"error":job.error,"clips":clips}
