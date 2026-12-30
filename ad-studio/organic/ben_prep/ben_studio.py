"""Ben studio source: 1920x1080, Ben framed in a centred 608x1080 portrait strip [656,1264] (same layout as Ann's
studio file). Frames where Zoom's speaker view shows the interviewer use Ben's gallery tile instead (upscaled)."""
import subprocess, numpy as np, json
from scipy.ndimage import gaussian_filter1d
W,H=1280,720; FPS=25
runs=json.load(open("participants/ben/avo_ben_runs.json"))["runs"]
faces=json.load(open("participants/ben/faces5.json"))
n5=len(faces); t5=np.arange(n5)/5
fx=np.array([f[0] if f else np.nan for f in faces]); fy=np.array([f[1] if f else np.nan for f in faces])
ok=~np.isnan(fx)
fx=np.interp(t5,t5[ok],fx[ok]); fy=np.interp(t5,t5[ok],fy[ok])
fx=gaussian_filter1d(fx,10); fy=gaussian_filter1d(fy,10)      # ~2 s smoothing: a calm virtual camera
CH=600; CW=int(round(CH*608/1080))                                # crop 338x600 around the face
def isben(t):
    for a,b,v in runs:
        if a<=t<b: return v
    return False
dur=748.5; N=int(dur*FPS)
A=subprocess.Popen(["ffmpeg","-nostdin","-v","error","-i","media/ben/raw/ben_avo.mp4","-vf",f"fps={FPS}","-f","rawvideo","-pix_fmt","rgb24","-"],stdout=subprocess.PIPE)
G=subprocess.Popen(["ffmpeg","-nostdin","-v","error","-i","media/ben/raw/ben_gvo.mp4","-vf",f"fps={FPS},crop=640:360:0:180,scale=1280:720:flags=lanczos","-f","rawvideo","-pix_fmt","rgb24","-"],stdout=subprocess.PIPE)
out=subprocess.Popen(["ffmpeg","-nostdin","-v","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s","608x1080","-r",str(FPS),"-i","-",
    "-i","media/ben/raw/ben_avo.mp4","-map","0:v","-map","1:a","-vf","pad=1920:1080:656:0:black",
    "-c:v","libx264","-crf","13","-preset","medium","-pix_fmt","yuv420p","-c:a","copy","-shortest","media/ben/edit/ben_edit_studio.mp4"],stdin=subprocess.PIPE)
import cv2
src_log=[]
for i in range(N):
    a=A.stdout.read(W*H*3); g=G.stdout.read(W*H*3)
    if len(a)<W*H*3 or len(g)<W*H*3: break
    t=i/FPS
    b=isben(t)
    f=np.frombuffer(a if b else g,np.uint8).reshape(H,W,3)
    k=min(int(t*5),n5-1)
    cx=float(np.clip(fx[k],CW/2,W-CW/2)); cy=float(np.clip(fy[k]+40,CH/2,H-CH/2))   # face a little above centre
    x0=int(round(cx-CW/2)); y0=int(round(cy-CH/2))
    crop=f[y0:y0+CH,x0:x0+CW]
    img=cv2.resize(crop,(608,1080),interpolation=cv2.INTER_LANCZOS4)
    # gentle unsharp to offset the upscale
    bl=cv2.GaussianBlur(img,(0,0),1.2); img=cv2.addWeighted(img,1.35,bl,-0.35,0)
    out.stdin.write(img.tobytes()); src_log.append(0 if b else 1)
out.stdin.close(); out.wait()
json.dump(src_log,open("participants/ben/studio_src_gallery.json","w"))
print("frames",len(src_log),"gallery frames",sum(src_log))
