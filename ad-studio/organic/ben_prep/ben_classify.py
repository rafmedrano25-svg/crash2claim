import subprocess, numpy as np, json
def frames(path, vf, w, h):
    raw = subprocess.run(["ffmpeg","-nostdin","-v","error","-i",path,"-vf",vf,"-f","rawvideo","-pix_fmt","gray","-"],capture_output=True,check=True).stdout
    return np.frombuffer(raw,np.uint8).reshape(-1,h,w).astype(float)
A = frames("media/ben/raw/ben_avo.mp4","fps=5,scale=64:36",64,36)
L = frames("media/ben/raw/ben_gvo.mp4","fps=5,crop=640:360:0:180,scale=64:36",64,36)
R = frames("media/ben/raw/ben_gvo.mp4","fps=5,crop=640:360:640:180,scale=64:36",64,36)
n = min(len(A),len(L),len(R))
def corr(a,b):
    a=a-a.mean((1,2),keepdims=True); b=b-b.mean((1,2),keepdims=True)
    return (a*b).sum((1,2))/np.sqrt((a*a).sum((1,2))*(b*b).sum((1,2))+1e-9)
cl, cr = corr(A[:n],L[:n]), corr(A[:n],R[:n])
ben = (cl > cr)
# runs
runs=[]; s=0
for i in range(1,n+1):
    if i==n or ben[i]!=ben[s]:
        runs.append([round(s/5,2), round(i/5,2), bool(ben[s])]); s=i
json.dump({"runs":runs,"cl":cl.round(3).tolist(),"cr":cr.round(3).tolist()},open("participants/ben/avo_ben_runs.json","w"))
print(len(runs)); print([r for r in runs if r[1]-r[0]>=1][:60])
print("low-confidence frames", int((np.abs(cl-cr)<0.1).sum()), "of", n)
