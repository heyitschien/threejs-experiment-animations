from pathlib import Path
import json, itertools, math
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Polygon, Rectangle
from scipy.spatial import ConvexHull
from matplotlib.lines import Line2D
P=Path(__file__).parent
source=P/'geometry.json'
if not source.exists(): source=P.parent/'living_window_v02/geometry.json'
parts=json.loads(source.read_text())['parts']; assert len(parts)==59
BG='#f7f7f2'; INK='#203c36'; MUT='#526b65'; BLUE='#1686b0'; GOLD='#b07636'; LINE='#48625c'
C={'frame':'#50675e','timber':'#c5a17a','glass':'#c4e5eb','vent':'#81968c','shade':'#99a9a1','gasket':'#343f3d','screen':'#aed0c2'}
plt.rcParams.update({'font.family':'DejaVu Sans','font.size':11,'text.color':INK,'axes.labelcolor':INK,'axes.edgecolor':MUT,'savefig.facecolor':BG,'svg.fonttype':'none'})
SIG=np.array(list(itertools.product([-1,1],repeat=3)))
def verts(p):
 a=math.radians(p['rotation_x_deg']);r=np.array([[1,0,0],[0,math.cos(a),-math.sin(a)],[0,math.sin(a),math.cos(a)]])
 return SIG*np.array(p['size'])/2@r.T+np.array(p['center'])
V={p['name']:verts(p) for p in parts}; allv=np.concatenate(list(V.values())); extent=allv.max(0)-allv.min(0); assert np.allclose(extent[[0,2]],[1200,1500]); print('Actual envelope',extent)
def fig(title,sub,no):
 f=plt.figure(figsize=(16,10),facecolor=BG);f.text(.045,.945,'INVENTION LAB   /   001',fontsize=11,color=MUT,weight='bold');f.text(.045,.89,title,fontsize=29,weight='bold');f.text(.045,.85,sub,fontsize=12,color=MUT);f.text(.95,.945,no,ha='right',fontsize=14,weight='bold');f.add_artist(Line2D([.045,.955],[.825,.825],transform=f.transFigure,color='#b4c3bb',lw=1));f.text(.045,.035,'LIVING WINDOW  •  v0.2 concept geometry  •  dimensions in mm  •  not for construction',fontsize=10,color=MUT);f.text(.955,.035,'DIGITAL R&D / NOT PERFORMANCE VALIDATED',ha='right',fontsize=9,color=MUT);return f
def ax(f,rect,title):
 a=f.add_axes(rect);a.set_facecolor(BG);a.set_title(title,loc='left',fontsize=13,weight='bold',pad=10);a.set_aspect('equal');a.axis('off');return a
def hull(v):return v[ConvexHull(v).vertices]
def ortho(a,ids,axes,depth,reverse=False):
 for p in sorted(ids,key=lambda p:p['center'][depth],reverse=reverse):
  v=V[p['name']][:,axes];a.add_patch(Polygon(hull(v),closed=True,facecolor=C[p['material']],edgecolor=LINE,lw=.55,alpha=.72 if p['material']=='glass' else 1))
def dim(a,p1,p2,label,off=0):
 x,y=p1;u,v=p2; horizontal=abs(y-v)<1e-6
 if horizontal:
  a.plot([x,x],[y,y+off],color=MUT,lw=.6);a.plot([u,u],[v,v+off],color=MUT,lw=.6);a.annotate('',(u,v+off),(x,y+off),arrowprops=dict(arrowstyle='<->',color=MUT,lw=.85));a.text((x+u)/2,y+off+(22 if off>0 else -22),label,ha='center',va='bottom' if off>0 else 'top',fontsize=10,color=INK)
 else:
  a.plot([x,x+off],[y,y],color=MUT,lw=.6);a.plot([u,u+off],[v,v],color=MUT,lw=.6);a.annotate('',(u+off,v),(x+off,y),arrowprops=dict(arrowstyle='<->',color=MUT,lw=.85));a.text(x+off+(20 if off>0 else -20),(y+v)/2,label,rotation=90,ha='left' if off>0 else 'right',va='center',fontsize=10,color=INK)
def note(f,x,y,head,body):f.text(x,y,head,fontsize=12,weight='bold');f.text(x,y-.028,body,fontsize=11,color=MUT,va='top',linespacing=1.6)
def save(f,name):
 for e in ['png','svg']:f.savefig(P/f'{name}.{e}',dpi=200)
 plt.close(f)
# 01 orthographic board: exterior looking +Y; interior looking -Y.
f=fig('Dimensioned orthographic blueprint','Three views of the nominal envelope, directly projected from the 59-component model.','B / 01')
a=ax(f,[.055,.12,.34,.65],'A  Exterior elevation / shade deployed');ortho(a,parts,[0,2],1,True);dim(a,(0,0),(1200,0),'1,200',-95);dim(a,(0,0),(0,1500),'1,500',-90);dim(a,(0,1320),(0,1440),'120',-225);a.set_xlim(-285,1250);a.set_ylim(-155,1570)
a=ax(f,[.40,.12,.31,.65],'B  Interior elevation');ortho(a,parts,[0,2],1,False);dim(a,(60,220),(1140,220),'1,080',-45);dim(a,(1140,220),(1140,1280),'1,060',100);dim(a,(200,1395),(1000,1395),'800 slot',165);a.set_xlim(-35,1320);a.set_ylim(-60,1640)
a=ax(f,[.735,.27,.18,.48],'C  Side / full envelope');ortho(a,parts,[1,2],0,False);dim(a,(-50,0),(50,0),'100',-110);dim(a,(allv.min(0)[1],1500),(50,1500),f'{extent[1]:.1f}',140);a.set_xlim(-245,160);a.set_ylim(-185,1750)
note(f,.73,.225,'Model dimensions','Frame: 1,200 × 1,500 × 100\nFull depth: '+f'{extent[1]:.1f}'+' incl. shade\n13 slats • 80 pitch • −25° about X')
save(f,'01_blueprint')
# 02 section, exact intersection at x=600. y outside left; z up.
def section(a,subset,zoffset=0):
 for p in subset:
  v=V[p['name']];
  if v[:,0].min()<600<v[:,0].max():
   points=v[:,[1,2]].copy();points[:,1]-=zoffset;a.add_patch(Polygon(hull(points),closed=True,fc=C[p['material']],ec=LINE,lw=.8,alpha=.8 if p['material']=='glass' else 1))
f=fig('Section A–A / breathing chamber','True centerline section at X = 600. Arrows show a possible path, not a simulated flow field.','B / 02')
a=ax(f,[.06,.13,.23,.65],'A  Full vertical section');section(a,parts);a.set_xlim(-205,110);a.set_ylim(-70,1560);a.text(-175,-45,'OUT',color=MUT,fontsize=9);a.text(70,-45,'IN',color=MUT,fontsize=9);a.add_patch(Rectangle((-84,55),146,130,fill=False,edgecolor=BLUE,lw=1.5,ls='--'));a.text(-175,120,'B →',color=BLUE,weight='bold');a.add_patch(Rectangle((-25,650),50,140,fill=False,edgecolor=GOLD,lw=1.5,ls='--'));a.text(-175,710,'C →',color=GOLD,weight='bold')
a=ax(f,[.30,.35,.43,.41],'B  Lower vent / enlarged section');section(a,[p for p in parts if p['name'].startswith('lower_') and p['center'][2]<180],60)
# actual gaps: cross first baffle above z55, second below z65, then rise to interior slot 75..95.
path=np.array([[-82,35],[-36,35],[-29,75],[-10,75],[3,50],[25,50],[31,85],[64,85]])
a.plot(*path.T,color=BLUE,lw=2,ls='--');a.annotate('',(72,85),(61,85),arrowprops=dict(arrowstyle='->',lw=2,color=BLUE));a.text(-80,10,'OUTDOOR',color=MUT,fontsize=9);a.text(54,10,'INDOOR',color=MUT,fontsize=9)
for n,xy,xytext in [('1',(-42,34),(-73,77)),('2',(-19,33),(-35,-13)),('3',(15,97),(2,133)),('4',(41,108),(58,133)),('5',(-62,54),(-80,115))]:
 a.annotate(n,xy,xytext=xytext,ha='center',va='center',color=INK,weight='bold',bbox=dict(boxstyle='circle,pad=.3',fc=BG,ec=MUT),arrowprops=dict(arrowstyle='-',lw=.8,color=MUT))
dim(a,(-50,0),(50,0),'100',-26);dim(a,(50,0),(50,120),'120',37);a.set_xlim(-97,105);a.set_ylim(-45,148)
a=ax(f,[.34,.12,.30,.17],'C  Insulated glazing / section');
for p in parts:
 if p['name'].startswith('glazing'):
  v=V[p['name']];a.add_patch(Rectangle((v[:,1].min(),0),np.ptp(v[:,1]),35,fc=C['glass'],ec=LINE,lw=.8))
a.axvspan(-6,6,color='#e5efed',alpha=.7);a.text(-9,16,'6',ha='center');a.text(0,16,'12',ha='center');a.text(9,16,'6',ha='center');dim(a,(-12,0),(12,0),'24',-5);a.set_xlim(-25,25);a.set_ylim(-35,39)
note(f,.75,.73,'Vent component key','1   Insect-screen envelope\n2   Lower baffle A\n3   Upper baffle B\n4   Damper (open position)\n5   Exterior rain canopy')
note(f,.75,.46,'Nominal openings','800 × 20 each face\nStaggered by 50 vertically\nUpper vent uses same section')
note(f,.75,.28,'Not yet modeled','Drainage and weep paths\nThermal breaks and fasteners\nDamper linkage / closure seals')
save(f,'02_section_cutaway')
# 03 exploded assembly, seven groups separated for clarity; CAD vertices projected in axonometric.
def group(p):
 n=p['name'];m=p['material']
 if n.startswith('shade'):return 0
 if n.startswith(('lower_','upper_')) and not n.startswith(('lower_rail','upper_rail')):return 1 if n.startswith('lower_') else 2
 if m=='timber':return 5
 if n.startswith(('glazing','spacer')):return 4
 return 3
# custom iso projection x to right, y up-right, z up; view from negative y, positive x, positive z.
U=np.array([.94,.342,0]); W=np.array([-.117,.321,.94]); D=np.cross(U,W)
faces=[]
# signed cube face quads, sorted around face normal using projected hull.
def iso_group(a,pp):
 ff=[]
 for p in pp:
  v=V[p['name']];
  for k in range(3):
   for s in [-1,1]:
    q=v[SIG[:,k]==s]; proj=np.column_stack((q@U,q@W));
    if abs(np.linalg.det(np.stack((proj[1]-proj[0],proj[2]-proj[0]))))<1e-7:continue
    ff.append((q.mean(0)@D, hull(proj),p['material']))
 for depth,q,m in sorted(ff,key=lambda t:t[0]):a.add_patch(Polygon(q,closed=True,fc=C[m],ec=LINE,lw=.45,alpha=.40 if m=='glass' else 1))
 a.set_xlim(-150,1250);a.set_ylim(-230,1530)
f=fig('Exploded assembly / service modules','All 59 components retained; six groups separated spatially for identification. Separation is illustrative, not an assembly sequence.','B / 03')
groups=[[p for p in parts if group(p)==i] for i in range(6)]; assert sum(map(len,groups))==59
# main group row outside to inside, vents separately below.
for col,i,t in [(0,0,'01  Solar shade'),(1,3,'02  Structural frame'),(2,4,'03  Glazing pack'),(3,5,'04  Interior trim')]:
 a=ax(f,[.04+col*.235,.30,.215,.48],t);iso_group(a,groups[i]);f.text(.055+col*.235,.30,f'{len(groups[i])} components',fontsize=10,color=MUT)
for x,i,t in [(.08,1,'05  Lower vent'),(.54,2,'06  Upper vent')]:
 a=ax(f,[x,.09,.35,.16],t);pp=groups[i];iso_group(a,pp);vv=np.concatenate([V[p['name']] for p in pp]);p2=vv@W;a.set_ylim(p2.min()-50,p2.max()+50);a.set_xlim(-100,1250);f.text(x+.33,.14,f'{len(pp)} parts',fontsize=10,color=MUT)
# Group order already expressed by headings.
save(f,'03_exploded_assembly')
