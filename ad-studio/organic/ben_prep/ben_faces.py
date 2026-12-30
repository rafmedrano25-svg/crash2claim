import subprocess, numpy as np, json, cv2
casc = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
W,H=1280,720
p = subprocess.Popen(["ffmpeg","-nostdin","-v","error","-i","media/ben/raw/ben_avo.mp4","-vf","fps=5","-f","rawvideo","-pix_fmt","gray","-"],stdout=subprocess.PIPE)
runs=json.load(open("participants/ben/avo_ben_runs.json"))["runs"]
def isben(t):
    for a,b,v in runs:
        if a<=t<b: return v
    return False
out=[]; i=0
while True:
    buf=p.stdout.read(W*H)
    if len(buf)<W*H: break
    t=i/5; i+=1
    if not isben(t): out.append(None); continue
    g=np.frombuffer(buf,np.uint8).reshape(H,W)
    fs=casc.detectMultiScale(g,1.1,5,minSize=(50,50))
    if len(fs)==0: out.append(None); continue
    x,y,w,h=max(fs,key=lambda f:f[2]*f[3])
    out.append([float(x+w/2),float(y+h/2),float(w)])
json.dump(out,open("participants/ben/faces5.json","w"))
v=[o for o in out if o]; print(len(out),len(v)); a=np.array(v); print(np.percentile(a,[5,50,95],0).round(0))
