import ezdxf, math, random
from shapely.geometry import LineString, Polygon, Point, box
from shapely.ops import unary_union
random.seed(7)
W,H,gap=640,1000,1.6
panel=box(0,0,W,H)
def wave(y0,amp,ph): return [(x, y0+amp*math.sin(x/110+ph)) for x in range(-20,W+21,10)]
ys=[0,170,330,670,830,H]
waves=[wave(y,18,i*1.7) for i,y in enumerate(ys)]
lines=[LineString(w) for w in waves[1:-1]]
# vertical-ish lines inside bands (clipped between consecutive waves)
for i in range(len(ys)-1):
    band=Polygon(waves[i]+list(reversed(waves[i+1]))) if 0<i<len(ys)-2 else None
    lo=Polygon([(-20,-50)]+waves[i+1]+[(W+20,-50)]) if i==0 else None
    top=box(-20,ys[i]-40,W+20,ys[i+1]+40)
    xs=[150,320,490] if i!=2 else [60,580]
    for x in xs:
        x0=x+random.uniform(-25,25); x1=x+random.uniform(-45,45)
        lowb=[(x,-60) for x,_ in waves[i]] if i==0 else waves[i]
        upb=[(x,H+60) for x,_ in waves[i+1]] if i==len(ys)-2 else waves[i+1]
        bandp=Polygon(lowb+list(reversed(upb)))
        seg=LineString([(x0,ys[i]-60),(x1,ys[i+1]+60)]).intersection(bandp)
        if i==2: seg=seg.difference(Point(320,500).buffer(150))
        lines.append(seg)
# medallion in middle band
c=Point(320,500)
lines.append(c.buffer(150,quad_segs=48).exterior)
lines.append(c.buffer(60,quad_segs=48).exterior)
for a in range(0,360,60):
    r=math.radians(a); lines.append(LineString([(320+60*math.cos(r),500+60*math.sin(r)),(320+150*math.cos(r),500+150*math.sin(r))]))
lead=unary_union([l.buffer(gap/2,cap_style=2,quad_segs=8) for l in lines])
pieces=panel.difference(lead)
polys=[p for p in pieces.geoms if p.area>30]
# drop slivers created by vertical lines overshooting across waves: merge not needed; keep
print(len(polys))
doc=ezdxf.new('R2010'); doc.header['$INSUNITS']=4; m=doc.modelspace()
for p in polys:
    for ring in [p.exterior]+list(p.interiors):
        pts=[(round(x,2),round(y,2)) for x,y in ring.simplify(0.05).coords][:-1]
        m.add_lwpolyline(pts,close=True)
doc.saveas('exemple.dxf')
