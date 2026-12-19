from PIL import Image,ImageDraw
import numpy as np, random as r, math as m
r.seed(3)
np.random.seed(4)
w,h=1400,530
def start(a,b):
 global im,d
 im=Image.new("RGB",(w,h)); d=ImageDraw.Draw(im)
 for y in range(h): d.line((0,y,w,y),tuple(int(i+(j-i)*min(1,y/360)) for i,j in zip(a,b)))
def end(i):
 a=np.array(im).astype(float)
 Image.fromarray(np.clip(a+np.random.normal(0,9,(h,w,1)),0,255).astype('uint8')).resize((980,371),Image.Resampling.LANCZOS).save('web/'+str(i)+'.jpg',quality=94)
def mountain(ys,c,k=1):
 x=np.arange(w)
 v=np.interp(x,np.linspace(0,w-1,len(ys)),ys)
 for s in [120,48,20,8,3]:
  v+=np.interp(x,np.arange(0,w+s,s),np.random.randn(len(np.arange(0,w+s,s)))*s**.67*k)
 d.polygon([(0,h),*zip(x,v),(w,h)],c)
 return v
def trees(v,c,q):
 for x in range(w):
  if r.random()>.32: continue
  y=v[x]+6
  t=r.uniform(6,q)
  d.line((x,y,x,y-t),c,2)
  for j in range(2,int(t),2):
   l=r.random()*j*.21
   d.line((x-l,y-t+j+l*.4,x,y-t+j,x+l,y-t+j+l*.6),c,2)
def birds(x,y,c):
 for a,b,s in [(0,0,23),(68,-27,16),(-56,-37,12),(122,9,11)]:
  X=x+a;Y=y+b
  d.line((X-s,Y-s*.35,X-s*.35,Y-s*.25,X,Y,X+s*.35,Y-s*.48,X+s,Y-s*.65),c,4)
start((188,213,206),(255,244,213))
d.ellipse((872,65,1046,239),'#fff6d9')
mountain([185,220,140,200,160,245,222,260,156,132],'#b4cbc0')
mountain([190,125,195,240,303,260,230,300,231,170],'#87aba3')
mountain([120,176,260,245,322,392,290,289,220],'#548982')
for y in range(346,530): d.line((0,y,w,y),'#c9dbca')
for i in range(750):
 x=r.randrange(w);y=r.randrange(348,530);d.line((x,y,x+r.randrange(5,90),y),r.choice(['#ecedd6','#94b6ac']),2)
for ys,c,q in [([479,520,530,440,390,326,298],'#356961',45),([246,318,380,452,510,580,610],'#245856',78),([347,410,520,650,670,565,437],'#113d3e',130)]:
 trees(mountain(ys,c,.35),c,q)
birds(595,97,'#335c57')
end(0)
start((216,182,145),(255,232,190))
def poly(v,c):d.polygon(v,c)
poly([(0,530),(0,300),(360,170),(550,233),(550,530)],'#ad6746')
poly([(0,530),(0,300),(360,170),(360,530)],'#e9ae77')
poly([(960,530),(960,234),(1400,89),(1400,530)],'#f8cb92')
poly([(662,100),(1080,-36),(1080,530),(662,530)],'#ae603d')
for x in range(720,1080,42):
 y=180-(x-720)*.3
 poly([(x,y),(x+17,y-5),(x+17,530),(x,530)],'#683e32')
poly([(235,190),(677,53),(677,530),(235,530)],'#ffda9e')
poly([(677,53),(758,103),(758,530),(677,530)],'#9a5032')
for x,y,l,c in [(452,365,157,'#b76a45'),(482,375,132,'#66362a')]:
 d.ellipse((x-l,y-l,x+l,y+l),c);d.rectangle((x-l,y,x+l,530),c)
poly([(235,290),(620,530),(235,530)],'#d08553')
poly([(0,395),(460,530),(0,530)],'#f4ba80')
for i in range(13):
 x=656+42*i;y=520-22*i
 d.rectangle((x,y,1400,530),'#c17a50');d.rectangle((x,y,1400,y+5),'#ffdda3')
poly([(1060,530),(1060,350),(1400,206),(1400,530)],'#ffe1a9')
poly([(1060,530),(1060,350),(1000,330),(1000,530)],'#ac5837')
birds(140,107,'#724736')
end(1)
start((142,183,206),(247,239,217))
mountain([184,216,261,275,300,330,410],'#95b3bf',.6)
mountain([218,242,296,318,356,400,430],'#60889f',.6)
d.rectangle((0,304,w,h),'#538aaa')
for i in range(3300):
 x=r.randrange(w);y=r.randrange(305,530);d.line((x,y,x+r.randrange(5,106),y),r.choice(['#91b5c6','#d2dad4','#366889'] if y<370 else ['#275775','#6399b2','#397697']),r.randrange(1,5))
mountain([249,295,337,381,444,530,550,570,590,590],'#28516b',.55)
mountain([301,380,396,495,560,620,730,700,700],'#153a52',.8)
poly([(843,405),(986,405),(960,423),(869,423)],'#1a394a')
poly([(919,176),(919,392),(831,392)],'#fff9df')
poly([(927,228),(990,392),(927,392)],'#ffe7bc')
d.line((922,168,922,414),'#3b5162',4)
birds(650,153,'#335671')
end(2)
im=Image.new('RGBA',(1024,1024));d=ImageDraw.Draw(im)
d.rounded_rectangle((52,52,972,972),210,'#187769')
for i,c in enumerate(['#86cabb','#c0e7da','#ffffff']):
 x=230+156*i
 poly([(x,360+45*i),(x+241,186+45*i),(x+241,589+45*i),(x,763+45*i)],c)
im.save('web/icon.png')
