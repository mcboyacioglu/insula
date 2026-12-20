import sys, json, math, collections, glob, os
import pyarrow.parquet as pq, numpy as np
from PIL import Image
from shapely import wkb
from shapely.geometry import LineString, Point, Polygon, MultiPolygon, box, mapping
from shapely.ops import polygonize, unary_union, substring
from shapely.strtree import STRtree
D = sys.argv[1]; OUT = sys.argv[2]; DIST = sys.argv[3] if len(sys.argv) > 3 else 'Kadıköy'; PFX = sys.argv[4] if len(sys.argv) > 4 else ''
# --- Kadıköy + mahalleler
divs = pq.read_table(f'{D}/{PFX}division_area.parquet').to_pylist()
kad = [wkb.loads(r['geometry']) for r in divs if r['subtype']=='county' and r['names']['primary']==DIST][0]
mah = []
for r in divs:
    if r['subtype']=='macrohood':
        g = wkb.loads(r['geometry'])
        if kad.contains(g.representative_point()) and g.intersection(kad).area/g.area>0.6:
            mah.append((r['names']['primary'].replace(' Mahallesi',''), g.intersection(kad)))
print('mahalle', len(mah), [m[0] for m in mah])
LAT0 = kad.centroid.y; LON0 = kad.centroid.x
KX = 111320*math.cos(math.radians(LAT0)); KY = 110540
def P(lon,lat): return ((lon-LON0)*KX, (LAT0-lat)*KY)   # y down
# --- elevation
tiles = {}
for f in glob.glob(f'{D}/tiles/*.png'):
    z,x,y = map(int, os.path.basename(f)[:-4].split('_'))
    a = np.asarray(Image.open(f).convert('RGB')).astype(float)
    tiles[(x,y)] = a[:,:,0]*256+a[:,:,1]+a[:,:,2]/256-32768
def elev(lon,lat):
    n=2**14; fx=(lon+180)/360*n; fy=(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n
    tx,ty=int(fx),int(fy); px=(fx-tx)*256-0.5; py=(fy-ty)*256-0.5
    a=tiles[(tx,ty)]; x0=max(0,min(254,int(px))); y0=max(0,min(254,int(py))); dx=min(1,max(0,px-x0)); dy=min(1,max(0,py-y0))
    v=a[y0,x0]*(1-dx)*(1-dy)+a[y0,x0+1]*dx*(1-dy)+a[y0+1,x0]*(1-dx)*dy+a[y0+1,x0+1]*dx*dy
    return max(0.0,float(v))
# --- roads
KEEP = {'residential','tertiary','primary','secondary','living_street','unclassified','pedestrian','cycleway','trunk','service'}
segs = pq.read_table(f'{D}/{PFX}seg.parquet').to_pylist()
area = kad.buffer(0.0004)
names=[]; nidx={}
def nm(s):
    if not s: return -1
    if s not in nidx: nidx[s]=len(names); names.append(s)
    return nidx[s]
nodes={}; nodelist=[]
def node(cid, lon, lat):
    if cid not in nodes:
        nodes[cid]=len(nodelist); nodelist.append([lon,lat])
    return nodes[cid]
edges=[]
CLS={'primary':1,'trunk':1,'secondary':2,'tertiary':3,'residential':4,'living_street':4,'unclassified':4,'service':5,'pedestrian':6,'cycleway':6}
for r in segs:
    if r['subtype']!='road' or r['class'] not in KEEP: continue
    if r['subclass'] in ('driveway','parking_aisle','link','cycle_crossing','sidewalk','crosswalk'): 
        if not (r['subclass']=='link' and r['class'] in ('primary','secondary','tertiary')): continue
    g = wkb.loads(r['geometry'])
    if not area.intersects(g): continue
    if not kad.contains(g.interpolate(0.5, normalized=True)): continue
    flags=set()
    for fr in (r['road_flags'] or []):
        for v in fr['values']: flags.add(v)
    bridge = 'is_bridge' in flags or 'is_tunnel' in flags
    con = sorted(r['connectors'], key=lambda c:c['at'])
    gm = LineString([P(*c) for c in g.coords]); L = gm.length   # 'at' is a fraction of metric length
    def unP(x, y): return (LON0 + x / KX, LAT0 - y / KY)
    for a,b in zip(con, con[1:]):
        if b['at']-a['at'] < 1e-9: continue
        sub = substring(gm, a['at']*L, b['at']*L)
        cs = [unP(*c) for c in sub.coords]
        na = node(a['connector_id'], *cs[0]); nb = node(b['connector_id'], *cs[-1])
        if na==nb and len(cs)<3: continue
        edges.append(dict(a=na,b=nb,cs=cs,cls=CLS[r['class']],name=nm((r['names'] or {}).get('primary')),bridge=bridge,oneway=False))
print('edges',len(edges),'nodes',len(nodelist))
# drop small disconnected components
adj=collections.defaultdict(list)
for i,e in enumerate(edges): adj[e['a']].append(i); adj[e['b']].append(i)
seen={}; comp=0
for s in list(adj):
    if s in seen: continue
    st=[s]; seen[s]=comp
    while st:
        u=st.pop()
        for ei in adj[u]:
            e=edges[ei]
            for v in (e['a'],e['b']):
                if v not in seen: seen[v]=comp; st.append(v)
    comp+=1
cnt=collections.Counter(seen.values()); big=cnt.most_common(1)[0][0]
edges=[e for e in edges if seen[e['a']]==big]
used=sorted({e['a'] for e in edges}|{e['b'] for e in edges}); remap={o:i for i,o in enumerate(used)}
nodelist=[nodelist[o] for o in used]
for e in edges: e['a']=remap[e['a']]; e['b']=remap[e['b']]
print('kept edges',len(edges),'nodes',len(nodelist))
# project + elevation
nodesOut=[]
for lon,lat in nodelist:
    x,y=P(lon,lat); nodesOut.append([round(x,1),round(y,1),round(elev(lon,lat),1)])
totlen=0; lines=[]
for e in edges:
    pts=[P(*c) for c in e['cs']]
    pts[0]=tuple(nodesOut[e['a']][:2]); pts[-1]=tuple(nodesOut[e['b']][:2])
    ls=LineString(pts); e['len']=ls.length; totlen+=e['len']; lines.append(ls)
    za=nodesOut[e['a']][2]; zb=nodesOut[e['b']][2]
    if e['bridge']: zs=None
    else:
        zs=[]; d=0
        for i,c in enumerate(e['cs']):
            if i: d+=math.dist(pts[i],pts[i-1])
            zs.append(round(elev(*c),1))
        zs[0]=za; zs[-1]=zb
    e['pts']=pts; e['zs']=zs
print('total km', totlen/1000)
# mahalle of edge
mahP=[Polygon() if False else MultiPolygon([Polygon([P(*c) for c in p.exterior.coords]) for p in (m[1].geoms if hasattr(m[1],'geoms') else [m[1]]) if p.geom_type=='Polygon']) for m in mah]
mtree=STRtree(mahP)
def mahOf(pt):
    for i in mtree.query(pt):
        if mahP[i].contains(pt): return int(i)
    return -1
mlen=[0]*len(mah)
for e,ls in zip(edges,lines):
    e['m']=mahOf(ls.interpolate(0.5,normalized=True))
    if e['m']>=0: mlen[e['m']]+=e['len']
# blocks
polys=[p for p in polygonize(unary_union(lines)) ]
ltree=STRtree(lines)
blocks=[]
for p in polys:
    if p.area<150 or p.area>250000: continue
    ext=p.exterior; b=ext.buffer(2.5)
    eids=[]
    for i in ltree.query(b):
        ls=lines[i]
        if ls.length<0.5: continue
        inside=ls.intersection(b).length/ls.length
        if inside>0.8: eids.append(int(i))
    per=sum(edges[i]['len'] for i in eids)
    if not eids or per<ext.length*0.85: continue
    c=p.representative_point()
    s=p.simplify(1.0)
    blocks.append(dict(area=round(p.area), m=mahOf(c), e=eids, poly=[v for xy in s.exterior.coords[:-1] for v in (round(xy[0],1),round(xy[1],1))]))
print('blocks',len(blocks), 'm2', sum(b['area'] for b in blocks))
# backgrounds: water & parks
def polysOf(g):
    if g.is_empty: return []
    if g.geom_type=='Polygon': return [g]
    if hasattr(g,'geoms'): return [x for gg in g.geoms for x in polysOf(gg)]
    return []
clipbox = kad.envelope.buffer(0.01)
def proj(p, tol):
    q=Polygon([P(*c) for c in p.exterior.coords],[[P(*c) for c in r.coords] for r in p.interiors]).simplify(tol)
    if q.is_empty or q.geom_type!='Polygon': return None
    return [[v for xy in q.exterior.coords for v in (round(xy[0]),round(xy[1]))]]+[[v for xy in r.coords for v in (round(xy[0]),round(xy[1]))] for r in q.interiors]
# sea = box minus land of Türkiye
land=[wkb.loads(r['geometry']) for r in divs if r['subtype']=='region' and r['class']=='land']
sea=kad.envelope.buffer(0.06).difference(unary_union(land))
water=[proj(p,3) for p in polysOf(sea)]
for r in pq.read_table(f'{D}/{PFX}water.parquet').to_pylist():
    g=wkb.loads(r['geometry']).intersection(clipbox)
    for p in polysOf(g):
        if p.area>1e-7: water.append(proj(p,3))
parks=[]
for r in pq.read_table(f'{D}/{PFX}land_use.parquet').to_pylist():
    if r['subtype'] not in ('park','recreation','golf','cemetery','grass','green_space') and r['class'] not in ('park','garden','grass','cemetery','pitch','recreation_ground'): continue
    g=wkb.loads(r['geometry']).intersection(clipbox)
    for p in polysOf(g):
        if p.area>2e-8: parks.append(proj(p,2))
water=[w for w in water if w]; parks=[w for w in parks if w]
kadP=[proj(p,5) for p in polysOf(kad)]
out=dict(name=DIST, city='İstanbul', lat0=LAT0, lon0=LON0, kx=KX, ky=KY, totalLen=round(totlen),
  names=names,
  mahalle=[dict(name=m[0], len=round(mlen[i]), poly=proj(max(polysOf(mahP[i]),key=lambda q:q.area),5) if False else [[v for xy in max(polysOf(mahP[i]),key=lambda q:q.area).simplify(4).exterior.coords for v in (round(xy[0]),round(xy[1]))]]) for i,m in enumerate(mah)],
  outline=kadP,
  nodes=nodesOut,
  edges=[[e['a'],e['b'],round(e['len'],1),e['cls'],e['name'],e['m'],[v for xy in e['pts'] for v in (round(xy[0],1),round(xy[1],1))], e['zs']] for e in edges],
  blocks=[[b['area'],b['m'],b['e'],b['poly']] for b in blocks],
  water=water, parks=parks)
json.dump(out, open(OUT,'w'), separators=(',',':'), ensure_ascii=False)
print('bytes', os.path.getsize(OUT))
