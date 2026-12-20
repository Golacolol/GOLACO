"""Run from GOLACO with the MakeHuman makehuman/data directory as argument."""
import json, math, sys, hashlib
from pathlib import Path
data = Path(sys.argv[1])
def source(name, sha):
    raw = (data / name).read_bytes()
    digest = hashlib.sha1(b'blob %d\0' % len(raw) + raw).hexdigest()
    if digest != sha:
        raise ValueError(f'Unexpected input revision for {name}')
    return raw.decode().splitlines()

v, groups = [], {}
for line in source('3dobjs/base.obj','d26635e9326e3cca30778fd7b9c00062b03cce09'):
    if line.startswith('v '):
        v.append(list(map(float,line.split()[1:])))
    elif line.startswith('g '):
        group = groups.setdefault(line[2:],[])
    elif line.startswith('f '):
        group.append([int(n.split('/')[0])-1 for n in line.split()[1:]])
targets = [
    ('asian-male-young',1/3,'8cd3ef3e9ddb06ee2d166f75f9ac10871251f938'),
    ('african-male-young',1/3,'dd5743e48700267d76596f575bf17b4b5cc3b3e0'),
    ('caucasian-male-young',1/3,'c3b82f92c5ced85599199cd184b0faf3b3fc6881'),
    ('universal-male-young-maxmuscle-averageweight',.52,'b7c039c7f463fe1f1721b9ab269c7248d9c4f2f7')]
for name, weight, sha in targets:
    for line in source('targets/macrodetails/'+name+'.target',sha):
        if line and line[0].isdigit():
            index,*changes=line.split()
            for axis,value in enumerate(changes):
                v[int(index)][axis]+=float(value)*weight
j={}
for name,faces in groups.items():
    if name.startswith('joint-'):
        points=list(dict.fromkeys(i for face in faces for i in face))
        j[name[6:]]=[round(sum(v[i][axis] for i in points)/len(points),4) for axis in range(3)]
v=[[round(n,4) for n in pos] for pos in v]
f=groups['body']
def sub(a,b):return [x-y for x,y in zip(a,b)]
def dot(a,b):return sum(x*y for x,y in zip(a,b))
def unit(a):return [x/math.sqrt(dot(a,a)) for x in a]
def cross(a,b):return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
def region(test,shape):
 ids={};vs=[];faces=[]
 for face in f:
  if not all(test(*v[i]) for i in face):continue
  for i in face:
   if i not in ids:
    ids[i]=len(ids);vs.append(shape(v[i]))
  for k in range(2,len(face)):faces.extend(ids[i] for i in [face[0],face[k-1],face[k]])
 print(len(vs),len(faces)//3,[(round(min(x),3),round(max(x),3)) for x in zip(*vs)])
 return {'positions':[round(x*10000) for p in vs for x in p],'indices':faces}
def head(p):
 x,y,z=p
 return [.104*x,.102*(y-8.01),.101*(z-.53)]
def limb(first,middle,last,upper,lower,hint):
 a,b,c=[j['l-'+s] for s in (first,middle,last)]
 def coords(p,start,end,offset,length):
  up=unit(sub(start,end))
  right=unit(cross(up,hint))
  front=cross(right,up)
  rel=sub(p,start)
  return [.1*dot(rel,right),offset+length*dot(rel,up)/math.dist(start,end),.1*dot(rel,front)]
 def transform(p):
  x=coords(p,a,b,0,upper)
  y=coords(p,b,c,-upper,lower)
  t=max(0,min(1,(upper+.067+(x[1]+y[1])/2)/.134))
  return [t*i+(1-t)*k for i,k in zip(x,y)]
 return transform
arm=limb('shoulder','elbow','hand',.308,.563-.308,[0,0,1])
leg=limb('upper-leg','knee','ankle',.43,.38,[0,0,1])
out={'head':region(lambda x,y,z:y>6.43 and abs(x)<1.05,head),
'arm':region(lambda x,y,z:x>2.34 and y>0.6 and arm([x,y,z])[1]<-.122,arm),
'leg':region(lambda x,y,z:x>0 and -4.55<y<-.43 and x<3,leg)}
json.dump(out,open('src/ui/athlete.json','w'),separators=(',',':'))
